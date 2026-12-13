from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.database import get_database
from app.models.user import LoginRequest, TokenResponse, UserResponse
from app.services.auth_service import (
    create_access_token,
    get_current_user,
    serialize_user,
    verify_password,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/login", response_model=TokenResponse)
async def login(payload: LoginRequest, db: AsyncIOMotorDatabase = Depends(get_database)):
    ident = payload.identifier.strip().lower()
    user_doc = await db.users.find_one(
        {"$or": [{"username": ident}, {"email": ident}]}
    )
    if not user_doc or not verify_password(payload.password, user_doc.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid username/email or password.",
        )

    if not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is deactivated. Please contact your Super Admin.",
        )

    token = create_access_token(
        user_id=str(user_doc["_id"]),
        username=user_doc["username"],
        role_type=user_doc.get("role_type", "Received User"),
        allowed_modes=list(user_doc.get("allowed_modes", [])),
    )
    return {
        "access_token": token,
        "token_type": "bearer",
        "user": serialize_user(user_doc),
    }


@router.get("/me", response_model=UserResponse)
async def get_me(current_user=Depends(get_current_user)):
    return serialize_user(current_user)
