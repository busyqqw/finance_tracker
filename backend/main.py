"""FastAPI application entrypoint serving REST API and built React SPA."""

from __future__ import annotations

from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import FRONTEND_DIST_DIR
from .db import init_db
from .routers import ai, settings, transactions


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize SQLite schema on startup."""
    init_db()
    yield


app = FastAPI(title="Finance Tracker", version="1.0.0", lifespan=lifespan)

app.include_router(settings.router)
app.include_router(transactions.router)
app.include_router(ai.router)


@app.get("/api/health")
def health_check() -> dict[str, str]:
    """Readiness check for launcher and monitoring."""
    return {"status": "ok"}


if FRONTEND_DIST_DIR.exists():
    assets_dir = FRONTEND_DIST_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")


@app.get("/{full_path:path}")
def serve_spa(full_path: str) -> FileResponse:
    """Serve frontend static assets or fall back to index.html for client-side routes."""
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="API endpoint not found")

    if not FRONTEND_DIST_DIR.exists():
        raise HTTPException(
            status_code=503,
            detail="Frontend build not found. Run 'npm run build' in frontend/.",
        )

    candidate: Path = (FRONTEND_DIST_DIR / full_path).resolve()
    dist_root = FRONTEND_DIST_DIR.resolve()
    if full_path and candidate.is_file() and dist_root in candidate.parents:
        return FileResponse(str(candidate))

    index_file = dist_root / "index.html"
    if not index_file.exists():
        raise HTTPException(status_code=503, detail="index.html not found in frontend/dist")
    return FileResponse(str(index_file))
