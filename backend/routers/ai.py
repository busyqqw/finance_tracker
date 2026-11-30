"""AI analytics and financial chat endpoints."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from ..ai_service import GeminiServiceError, analyze_period, chat_with_finance_ai
from ..db import get_conn, row_to_dict

router = APIRouter(prefix="/api/ai", tags=["ai"])


class AnalyzeRequest(BaseModel):
    from_ts: int
    to_ts: int
    account_id: str | None = "all"


class ChatRequest(BaseModel):
    message: str
    account_id: str | None = "all"


@router.post("/analyze")
def run_analysis(payload: AnalyzeRequest) -> dict:
    """Aggregate selected period transactions and generate structured Gemini report."""
    with get_conn() as conn:
        try:
            res = analyze_period(
                conn=conn,
                from_ts=payload.from_ts,
                to_ts=payload.to_ts,
                account_id=payload.account_id,
            )
            return {"ok": True, **res}
        except GeminiServiceError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/analyses")
def get_analyses() -> dict:
    """Return recent AI period analyses."""
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, account_id, period_from, period_to, model, content, created_at FROM ai_analyses ORDER BY created_at DESC LIMIT 10"
        ).fetchall()
        return {"items": [row_to_dict(r) for r in rows]}


@router.get("/chat")
def get_chat_history() -> dict:
    """Return persisted AI chat messages."""
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT id, role, content, created_at FROM ai_chat_messages ORDER BY id ASC"
        ).fetchall()
        return {"items": [row_to_dict(r) for r in rows]}


@router.post("/chat")
def post_chat_message(payload: ChatRequest) -> dict:
    """Send a question to Gemini grounded in local SQLite financial data."""
    with get_conn() as conn:
        try:
            res = chat_with_finance_ai(
                conn=conn,
                message=payload.message,
                account_id=payload.account_id,
            )
            return {"ok": True, **res}
        except GeminiServiceError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.delete("/chat")
def clear_chat() -> dict:
    """Clear stored AI chat conversation history."""
    with get_conn() as conn:
        conn.execute("DELETE FROM ai_chat_messages")
        return {"ok": True}
