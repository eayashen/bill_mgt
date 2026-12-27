import logging
from datetime import datetime, timezone
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.services.auth_service import hash_password

logger = logging.getLogger(__name__)


async def ensure_super_admin(db: AsyncIOMotorDatabase) -> None:
    """Create an initial Super Admin account from env settings if the users collection is empty."""
    if await db.users.count_documents({}) > 0:
        return

    username = settings.BOOTSTRAP_ADMIN_USERNAME.strip().lower()
    email = settings.BOOTSTRAP_ADMIN_EMAIL.strip().lower()
    password = settings.BOOTSTRAP_ADMIN_PASSWORD
    if not (username and email and password):
        logger.info(
            "Users collection is empty and BOOTSTRAP_ADMIN_* env vars are not set; skipping bootstrap user creation."
        )
        return

    now = datetime.now(timezone.utc)
    await db.users.insert_one(
        {
            "full_name": "System Super Admin",
            "username": username,
            "email": email,
            "password_hash": hash_password(password),
            "role_type": "Super Admin",
            "is_super_admin": True,
            "is_dw_staff": False,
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
