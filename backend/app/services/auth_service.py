from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
import bcrypt
import jwt
from bson import ObjectId
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from motor.motor_asyncio import AsyncIOMotorDatabase

from app.config import settings
from app.database import get_database

bearer_scheme = HTTPBearer(auto_error=False)

VALID_MODES = ("Received", "Checked", "Approved")


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("utf-8")


def verify_password(password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(password.encode("utf-8"), password_hash.encode("utf-8"))
    except ValueError:
        return False


def create_access_token(user_id: str, username: str, role_type: str, allowed_modes: List[str]) -> str:
    """Create a signed JWT access token."""
    now = datetime.now(timezone.utc)
    expire = now + timedelta(minutes=settings.JWT_EXPIRE_MINUTES)
    payload = {
        "sub": user_id,
        "username": username,
        "role_type": role_type,
        "allowed_modes": allowed_modes,
        "iat": int(now.timestamp()),
        "exp": int(expire.timestamp()),
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> Dict[str, Any]:
    """Decode and validate a JWT access token."""
    try:
        return jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except jwt.ExpiredSignatureError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired. Please sign in again.",
        ) from exc
    except jwt.PyJWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authentication token.",
        ) from exc


def serialize_user(doc: Dict[str, Any]) -> Dict[str, Any]:
    """Convert a MongoDB user document into a safe API response dict."""
    return {
        "id": str(doc["_id"]),
        "full_name": doc.get("full_name", ""),
        "username": doc.get("username", ""),
        "email": doc.get("email") or "",
        "role_type": doc.get("role_type", "Received User"),
        "is_super_admin": bool(doc.get("is_super_admin", False)),
        "is_dw_staff": bool(doc.get("is_dw_staff", False)),
        "allowed_modes": [m for m in ("Approved", "Checked", "Received") if m in doc.get("allowed_modes", [])],
        "is_active": bool(doc.get("is_active", True)),
        "employee_name": doc.get("employee_name", doc.get("full_name", "")),
        "employee_id": doc.get("employee_id", ""),
        "designation": doc.get("designation", ""),
        "budget_code": doc.get("budget_code", ""),
        "account_no": doc.get("account_no", ""),
        "bank_name_branch": doc.get("bank_name_branch", ""),
        "signature_data": doc.get("signature_data", ""),
        "created_at": doc.get("created_at"),
        "updated_at": doc.get("updated_at"),
    }


async def get_current_user(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: AsyncIOMotorDatabase = Depends(get_database),
) -> Dict[str, Any]:
    """Resolve and validate the current authenticated active user from Bearer JWT."""
    if credentials is None or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required.",
        )

    payload = decode_access_token(credentials.credentials)
    user_id = payload.get("sub")
    if not user_id or not ObjectId.is_valid(user_id):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid token subject.",
        )

    user_doc = await db.users.find_one({"_id": ObjectId(user_id)})
    if not user_doc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account not found.",
        )

    if not user_doc.get("is_active", True):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your account has been deactivated. Contact a Super Admin.",
        )

    return user_doc


def require_super_admin(current_user: Dict[str, Any] = Depends(get_current_user)) -> Dict[str, Any]:
    """Ensure the authenticated user has Super Admin privileges."""
    if not current_user.get("is_super_admin", False):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Super Admin permissions required.",
        )
    return current_user


def assert_user_has_mode(user_doc: Dict[str, Any], required_mode: str) -> None:
    """Enforce that the authenticated user is permitted to act in the required mode."""
    allowed_modes = user_doc.get("allowed_modes", [])
    if required_mode not in allowed_modes:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=f"Permission denied: '{required_mode}' mode is required for this action.",
        )
