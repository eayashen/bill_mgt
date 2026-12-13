from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.database import get_database
from app.models.user import PasswordChangeRequest, ProfileUpdate, UserResponse
from app.services.auth_service import get_current_user, hash_password, serialize_user, verify_password

router = APIRouter(prefix="/api/profile", tags=["Profile"])


@router.get("", response_model=UserResponse)
async def get_profile(current_user=Depends(get_current_user)):
    return serialize_user(current_user)


@router.put("", response_model=UserResponse)
async def update_profile(
    payload: ProfileUpdate,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    now = datetime.now(timezone.utc)
    update_fields = {
        "employee_name": payload.employee_name.strip(),
        "employee_id": payload.employee_id.strip(),
        "designation": payload.designation.strip(),
        "budget_code": payload.budget_code.strip(),
        "account_no": payload.account_no.strip(),
        "bank_name_branch": payload.bank_name_branch.strip(),
        "signature_data": payload.signature_data,
        "updated_at": now,
    }
    await db.users.update_one({"_id": current_user["_id"]}, {"$set": update_fields})
    updated = await db.users.find_one({"_id": current_user["_id"]})
    return serialize_user(updated)


@router.post("/change-password")
async def change_own_password(
    payload: PasswordChangeRequest,
    current_user=Depends(get_current_user),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if not verify_password(payload.old_password, current_user.get("password_hash", "")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Old password is incorrect.",
        )

    if payload.new_password != payload.confirm_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password and confirm password do not match.",
        )

    if payload.new_password == payload.old_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="New password must be different from old password.",
        )

    await db.users.update_one(
        {"_id": current_user["_id"]},
        {
            "$set": {
                "password_hash": hash_password(payload.new_password),
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )
    return {"message": "Password changed successfully."}
