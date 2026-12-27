from contextlib import asynccontextmanager
import logging
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.config import settings
from app.database import close_mongo_connection, connect_to_mongo
from app.routers import auth, bills, profile, templates, timesheets, users
from app.services.pdf_service import ensure_conveyance_template
from app.services.seed_service import ensure_super_admin

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(app: FastAPI):
    ensure_conveyance_template()
    try:
        db = await connect_to_mongo()
        await ensure_super_admin(db)
        logger.info("Connected to MongoDB database '%s' and verified indexes.", settings.MONGODB_DB_NAME)
    except Exception as exc:
        logger.error(
            "Failed to connect to MongoDB (%s). Check MONGODB_URI in backend/.env or start mongod. Error: %s",
            settings.MONGODB_URI,
            exc,
        )
        raise
    yield
    await close_mongo_connection()


app = FastAPI(
    title="Conveyance Bill Management & Approval API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(GZipMiddleware, minimum_size=500)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(profile.router)
app.include_router(users.router)
app.include_router(bills.router)
app.include_router(timesheets.router)
app.include_router(templates.router)


@app.get("/api/health")
async def health_check():
    return {
        "status": "ok",
        "database": settings.MONGODB_DB_NAME,
        "template": "conveyance.pdf",
    }
