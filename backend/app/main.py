import asyncio
import logging
from contextlib import asynccontextmanager, suppress
from pathlib import Path
from urllib.parse import urlparse
from alembic import command
from alembic.config import Config as AlembicConfig
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, FileResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy.exc import IntegrityError
from starlette.middleware.cors import CORSMiddleware
from app.core.config import config, ROOT
from app.database.db import SessionLocal
from app.models.entities import CompanySettings, AppSettings
from app.services.backup import backup_database
from app.api.routes import router

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("kadam")


@asynccontextmanager
async def lifespan(app):
    if config.environment == "production" and not config.setup_token:
        raise RuntimeError("SETUP_TOKEN is required in production.")
    command.upgrade(AlembicConfig(str(ROOT / "backend/alembic.ini")), "head")
    with SessionLocal() as db:
        if not db.get(CompanySettings, 1):
            db.add(CompanySettings(id=1))
        if not db.get(AppSettings, 1):
            db.add(AppSettings(id=1))
        db.commit()
    app.state.database_lock = asyncio.Lock()

    async def scheduled_backup():
        while True:
            try:
                async with app.state.database_lock:
                    await asyncio.to_thread(backup_database)
            except Exception:
                logger.exception("Automatic backup failed")
            await asyncio.sleep(86400)

    task = asyncio.create_task(scheduled_backup())
    yield
    task.cancel()
    with suppress(asyncio.CancelledError):
        await task


app = FastAPI(
    title="Kadam Outward Management",
    lifespan=lifespan,
    docs_url=None if config.environment == "production" else "/docs",
    redoc_url=None,
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=config.allowed_origins.split(","),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "DELETE"],
    allow_headers=["Content-Type", "X-CSRF-Token", "X-Requested-With"],
)


@app.middleware("http")
async def safety(request: Request, call_next):
    if request.url.path.startswith("/api"):
        if request.method not in ("GET", "HEAD", "OPTIONS"):
            origin = request.headers.get("origin")
            allowed = config.allowed_origins.split(",")
            if request.headers.get("X-Requested-With") != "KadamApp" or (
                origin and origin not in allowed
            ):
                return JSONResponse(
                    {"detail": "Request origin verification failed."}, 403
                )
            if int(request.headers.get("content-length", "0")) > 51 * 1024 * 1024:
                return JSONResponse({"detail": "Upload is too large."}, 413)
        # Single-worker serialization also excludes requests during a live database restore.
        async with request.app.state.database_lock:
            response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
    else:
        response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "SAMEORIGIN"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src 'self' blob:; object-src 'self' blob:; connect-src 'self'; frame-ancestors 'self'"
    )
    if config.secure_cookie:
        response.headers["Strict-Transport-Security"] = "max-age=31536000"
    return response


@app.exception_handler(IntegrityError)
async def conflict(request, exc):
    logger.warning("Database uniqueness constraint rejected a write")
    return JSONResponse(
        {
            "detail": "This record conflicts with an existing record. Refresh and try again."
        },
        409,
    )


app.include_router(router)
dist = ROOT / "frontend/dist"
if dist.exists():
    app.mount("/assets", StaticFiles(directory=dist / "assets"), name="assets")

    @app.get("/{path:path}")
    def frontend(path: str):
        if path.startswith("api/"):
            return JSONResponse({"detail": "Not found"}, 404)
        candidate = (dist / path).resolve()
        if candidate.is_relative_to(dist.resolve()) and candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(dist / "index.html")
