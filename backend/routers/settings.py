"""Settings, Monobank connection, Gemini test, and demo data endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..ai_service import GeminiServiceError, test_gemini_key
from ..config import CATEGORIES, DEFAULT_GEMINI_MODEL
from ..db import get_conn, get_setting, mask_secret, row_to_dict, set_setting
from ..demo_data import clear_demo_data, load_demo_transactions
from ..monobank import (
    MonobankError,
    MonobankRateLimitError,
    fetch_and_store_client_info,
    get_sync_cooldown_remaining,
)

router = APIRouter(prefix="/api/settings", tags=["settings"])


class MonobankConnectRequest(BaseModel):
    token: str | None = None


class AccountsTrackingRequest(BaseModel):
    tracked_ids: list[str]


class GeminiConfigRequest(BaseModel):
    api_key: str | None = None
    model: str = DEFAULT_GEMINI_MODEL


class GeminiTestRequest(BaseModel):
    api_key: str | None = None
    model: str | None = None


@router.get("")
def get_settings() -> dict:
    """Return masked credentials, tracked accounts, sync cooldown, and categories."""
    with get_conn() as conn:
        mono_token = get_setting(conn, "monobank_token")
        gemini_key = get_setting(conn, "gemini_api_key")
        gemini_model = get_setting(conn, "gemini_model") or DEFAULT_GEMINI_MODEL
        client_name = get_setting(conn, "monobank_client_name") or ""
        cooldown_sec, last_sync_ts = get_sync_cooldown_remaining(conn)

        accounts = [
            row_to_dict(r)
            for r in conn.execute(
                "SELECT id, name, type, currency_code, balance, credit_limit, masked_pan, is_tracked, is_demo, updated_at FROM accounts ORDER BY is_demo ASC, currency_code DESC, name ASC"
            ).fetchall()
        ]
        for acc in accounts:
            acc["is_tracked"] = bool(acc["is_tracked"])
            acc["is_demo"] = bool(acc["is_demo"])

        demo_exists = any(a["is_demo"] for a in accounts)

        return {
            "has_monobank_token": bool(mono_token),
            "monobank_token_masked": mask_secret(mono_token),
            "monobank_client_name": client_name,
            "has_gemini_api_key": bool(gemini_key),
            "gemini_api_key_masked": mask_secret(gemini_key),
            "gemini_model": gemini_model,
            "accounts": accounts,
            "categories": CATEGORIES,
            "sync_cooldown_remaining": cooldown_sec,
            "last_sync_at": last_sync_ts,
            "has_demo_data": demo_exists,
        }


@router.post("/monobank")
async def connect_monobank(payload: MonobankConnectRequest) -> dict:
    """Validate Monobank X-Token via /personal/client-info and save accounts."""
    with get_conn() as conn:
        token = (payload.token or "").strip() or (get_setting(conn, "monobank_token") or "").strip()
        if not token:
            raise HTTPException(status_code=400, detail="Введіть токен Monobank (X-Token).")
        try:
            result = await fetch_and_store_client_info(conn, token)
        except MonobankRateLimitError as exc:
            raise HTTPException(status_code=429, detail=exc.message) from exc
        except MonobankError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc

        return {
            "ok": True,
            "client_name": result["client_name"],
            "accounts": result["accounts"],
            "monobank_token_masked": mask_secret(token),
        }


@router.patch("/accounts")
def update_tracked_accounts(payload: AccountsTrackingRequest) -> dict:
    """Set which accounts are actively tracked and shown on the dashboard."""
    tracked_set = set(payload.tracked_ids)
    with get_conn() as conn:
        rows = conn.execute("SELECT id FROM accounts").fetchall()
        for r in rows:
            val = 1 if r["id"] in tracked_set else 0
            conn.execute("UPDATE accounts SET is_tracked = ? WHERE id = ?", (val, r["id"]))
        return {"ok": True, "tracked_count": len(tracked_set)}


@router.post("/gemini")
def save_gemini_settings(payload: GeminiConfigRequest) -> dict:
    """Save Gemini API key (if provided) and selected model name."""
    with get_conn() as conn:
        if payload.api_key is not None and payload.api_key.strip():
            set_setting(conn, "gemini_api_key", payload.api_key.strip())
        model = payload.model.strip() or DEFAULT_GEMINI_MODEL
        set_setting(conn, "gemini_model", model)
        saved_key = get_setting(conn, "gemini_api_key")
        return {
            "ok": True,
            "has_gemini_api_key": bool(saved_key),
            "gemini_api_key_masked": mask_secret(saved_key),
            "gemini_model": model,
        }


@router.post("/gemini/test")
def test_gemini_settings(payload: GeminiTestRequest) -> dict:
    """Test Gemini API key and model with a minimal request."""
    with get_conn() as conn:
        key = (payload.api_key or "").strip() or (get_setting(conn, "gemini_api_key") or "").strip()
        model = (payload.model or "").strip() or (get_setting(conn, "gemini_model") or DEFAULT_GEMINI_MODEL)
        try:
            res = test_gemini_key(key, model)
            if payload.api_key and payload.api_key.strip():
                set_setting(conn, "gemini_api_key", payload.api_key.strip())
            if payload.model and payload.model.strip():
                set_setting(conn, "gemini_model", model)
            return res
        except GeminiServiceError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.post("/demo/load")
def load_demo() -> dict:
    """Populate SQLite with demo accounts and transactions."""
    with get_conn() as conn:
        stats = load_demo_transactions(conn)
        return {"ok": True, **stats}


@router.delete("/demo")
def delete_demo() -> dict:
    """Remove all demo accounts and transactions."""
    with get_conn() as conn:
        stats = clear_demo_data(conn)
        return {"ok": True, **stats}
