import logging
from typing import Any, Dict, Optional
import certifi
from motor.motor_asyncio import AsyncIOMotorClient, AsyncIOMotorDatabase
from pymongo import ASCENDING, DESCENDING, IndexModel

from app.config import settings

logger = logging.getLogger(__name__)

_client: Optional[AsyncIOMotorClient] = None
_db: Optional[AsyncIOMotorDatabase] = None


async def connect_to_mongo() -> AsyncIOMotorDatabase:
    """Initialize MongoDB connection (Motor async client or explicit mock for offline tests) and ensure indexes."""
    global _client, _db

    if settings.USE_MOCK_DB:
        from mongomock_motor import AsyncMongoMockClient  # type: ignore[import]

        logger.warning("USE_MOCK_DB=true: using in-memory mongomock-motor client.")
        _client = AsyncMongoMockClient()  # type: ignore[assignment]
    else:
        uri = settings.MONGODB_URI.strip()
        client_kwargs: Dict[str, Any] = {"serverSelectionTimeoutMS": 8000}
        if uri.startswith("mongodb+srv://") or "tls=true" in uri.lower() or "ssl=true" in uri.lower():
            client_kwargs["tlsCAFile"] = certifi.where()

        _client = AsyncIOMotorClient(uri, **client_kwargs)
        # Verify server reachability early so misconfigured MONGODB_URI fails loudly
        await _client.admin.command("ping")

    _db = _client[settings.MONGODB_DB_NAME]
    await ensure_indexes(_db)
    return _db


async def ensure_indexes(db: AsyncIOMotorDatabase) -> None:
    """Create MongoDB collection indexes for users and bills."""
    existing_user_indexes = await db.users.index_information()
    uniq_email_info = existing_user_indexes.get("uniq_email")
    if uniq_email_info and not uniq_email_info.get("sparse"):
        await db.users.drop_index("uniq_email")

    await db.users.create_indexes(
        [
            IndexModel([("username", ASCENDING)], unique=True, name="uniq_username"),
            IndexModel([("email", ASCENDING)], unique=True, sparse=True, name="uniq_email"),
            IndexModel([("is_active", ASCENDING)], name="idx_user_active"),
            IndexModel([("allowed_modes", ASCENDING)], name="idx_user_allowed_modes"),
        ]
    )
    await db.bills.create_indexes(
        [
            IndexModel([("bill_no", ASCENDING)], unique=True, name="uniq_bill_no"),
            IndexModel([("claimant_id", ASCENDING), ("updated_at", DESCENDING)], name="idx_claimant_updated"),
            IndexModel([("status", ASCENDING), ("updated_at", DESCENDING)], name="idx_status_updated"),
            IndexModel([("status", ASCENDING), ("created_at", DESCENDING)], name="idx_status_created"),
            IndexModel([("submitted_at", DESCENDING)], name="idx_submitted_at"),
        ]
    )
    await db.timesheets.create_indexes(
        [
            IndexModel([("sheet_no", ASCENDING)], unique=True, name="uniq_sheet_no"),
            IndexModel([("claimant_id", ASCENDING), ("updated_at", DESCENDING)], name="idx_ts_claimant_updated"),
            IndexModel([("status", ASCENDING), ("updated_at", DESCENDING)], name="idx_ts_status_updated"),
        ]
    )


async def close_mongo_connection() -> None:
    """Close MongoDB client connection cleanly."""
    global _client, _db
    if _client is not None and not settings.USE_MOCK_DB:
        _client.close()
    _client = None
    _db = None


def get_database() -> AsyncIOMotorDatabase:
    """Dependency returning the active Motor database handle."""
    if _db is None:
        raise RuntimeError("Database connection is not initialized.")
    return _db


def set_database_override(db: AsyncIOMotorDatabase) -> None:
    """Allow test harnesses to inject an isolated test database."""
    global _db
    _db = db
