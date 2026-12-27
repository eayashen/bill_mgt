from datetime import datetime, timezone
from typing import Any, Dict, List
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, status
from motor.motor_asyncio import AsyncIOMotorDatabase
from pymongo.errors import DuplicateKeyError

from app.database import get_database
from app.models.user import PasswordResetRequest, UserCreate, UserResponse, UserUpdate
from app.services.auth_service import hash_password, require_super_admin, serialize_user

router = APIRouter(prefix="/api/users", tags=["User Management"])


@router.get("", response_model=List[UserResponse])
async def list_users(
    _=Depends(require_super_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    cursor = db.users.find({}, {"signature_data": 0}).sort("created_at", -1)
    docs = await cursor.to_list(length=500)
    return [serialize_user(d) for d in docs]


@router.post("", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
async def create_user(
    payload: UserCreate,
    _=Depends(require_super_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    now = datetime.now(timezone.utc)
    # Deduplicate modes preserving priority order (Approved > Checked > Received)
    ordered_modes = [m for m in ("Approved", "Checked", "Received") if m in payload.allowed_modes]
    if not payload.is_super_admin and not ordered_modes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Non-admin users must have at least one permitted mode (Received, Checked, or Approved).",
        )

    doc = {
        "full_name": payload.full_name.strip(),
        "username": payload.username,
        "password_hash": hash_password(payload.password),
        "role_type": payload.role_type,
        "is_super_admin": payload.is_super_admin,
        "is_dw_staff": payload.is_dw_staff,
        "allowed_modes": ordered_modes,
        "is_active": payload.is_active,
        "employee_name": payload.full_name.strip(),
        "employee_id": "",
        "designation": "",
        "budget_code": "",
        "account_no": "",
        "bank_name_branch": "",
        "signature_data": "",
        "created_at": now,
        "updated_at": now,
    }
    if payload.email:
        doc["email"] = payload.email
    try:
        res = await db.users.insert_one(doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A user with that username or email already exists.",
        ) from exc

    created = await db.users.find_one({"_id": res.inserted_id})
    return serialize_user(created)


@router.patch("/{user_id}", response_model=UserResponse)
async def update_user(
    user_id: str,
    payload: UserUpdate,
    admin_user=Depends(require_super_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user ID.")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if str(admin_user["_id"]) == user_id and payload.is_active is False:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot deactivate your own Super Admin account.",
        )

    updates: Dict[str, Any] = {"updated_at": datetime.now(timezone.utc)}
    unsets: Dict[str, str] = {}
    if payload.full_name is not None:
        updates["full_name"] = payload.full_name.strip()
    if "email" in payload.model_fields_set:
        if payload.email:
            updates["email"] = payload.email
        else:
            unsets["email"] = ""
    if payload.role_type is not None:
        updates["role_type"] = payload.role_type
    if payload.is_super_admin is not None:
        updates["is_super_admin"] = payload.is_super_admin
    if payload.is_dw_staff is not None:
        updates["is_dw_staff"] = payload.is_dw_staff
    if payload.is_active is not None:
        updates["is_active"] = payload.is_active
    if payload.allowed_modes is not None:
        ordered_modes = [m for m in ("Approved", "Checked", "Received") if m in payload.allowed_modes]
        is_admin = payload.is_super_admin if payload.is_super_admin is not None else target.get("is_super_admin", False)
        if not is_admin and not ordered_modes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Non-admin users must retain at least one permitted mode.",
            )
        updates["allowed_modes"] = ordered_modes

    update_op: Dict[str, Any] = {"$set": updates}
    if unsets:
        update_op["$unset"] = unsets

    try:
        await db.users.update_one({"_id": ObjectId(user_id)}, update_op)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email address is already in use by another account.",
        ) from exc

    updated = await db.users.find_one({"_id": ObjectId(user_id)})
    return serialize_user(updated)


@router.post("/{user_id}/reset-password")
async def reset_user_password(
    user_id: str,
    payload: PasswordResetRequest,
    _=Depends(require_super_admin),
    db: AsyncIOMotorDatabase = Depends(get_database),
):
    if not ObjectId.is_valid(user_id):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid user ID.")

    target = await db.users.find_one({"_id": ObjectId(user_id)})
    if not target:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    await db.users.update_one(
        {"_id": ObjectId(user_id)},
        {
            "$set": {
                "password_hash": hash_password(payload.new_password),
                "updated_at": datetime.now(timezone.utc),
            }
        },
    )
    return {"message": f"Password updated successfully for {target['username']}."}
