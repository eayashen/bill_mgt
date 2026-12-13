from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.services.auth_service import hash_password


async def ensure_super_admin(db: AsyncIOMotorDatabase) -> None:
    """Create the initial Super Admin account if the users collection is completely empty."""
    if await db.users.count_documents({}) > 0:
        return

    now = datetime.now(timezone.utc)
    await db.users.insert_one(
        {
            "full_name": "System Super Admin",
            "username": "superadmin",
            "email": "superadmin@icddrb.org",
            "password_hash": hash_password("Admin@123"),
            "role_type": "Super Admin",
            "is_super_admin": True,
            "allowed_modes": [],
            "is_active": True,
            "employee_name": "System Super Admin",
            "employee_id": "",
            "designation": "Systems Administrator",
            "budget_code": "",
            "account_no": "",
            "bank_name_branch": "",
            "signature_data": "",
            "created_at": now,
            "updated_at": now,
        }
    )
