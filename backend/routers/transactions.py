"""Accounts, Monobank statement sync, transactions, and analytics endpoints."""

from __future__ import annotations

import time
from collections import defaultdict
from datetime import datetime
from typing import Any

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from ..config import CATEGORIES, CURRENCY_INFO
from ..db import get_conn, get_setting, row_to_dict
from ..monobank import (
    MonobankError,
    MonobankRateLimitError,
    get_sync_cooldown_remaining,
    sync_statement,
)

router = APIRouter(prefix="/api", tags=["finance"])

TRANSFER_MCCS = {4829, 6536, 6537, 6538}
NON_REFUND_MCCS = {0, 4829, 6010, 6011, 6012, 6536, 6537, 6538}
OWN_TRANSFER_KEYWORDS = (
    "переказ на картку",
    "на банку",
    "з білої картки",
    "на білу картку",
    "з чорної картки",
    "на чорну картку",
    "поповнення з білої",
)


class SyncRequest(BaseModel):
    account_id: str
    from_ts: int
    to_ts: int


class UpdateCategoryRequest(BaseModel):
    category: str


def _is_transfer(mcc: int, description: str) -> bool:
    desc = description.lower()
    return mcc in TRANSFER_MCCS or any(kw in desc for kw in OWN_TRANSFER_KEYWORDS)


def _is_refund(mcc: int, description: str) -> bool:
    desc = description.lower()
    if any(kw in desc for kw in ("скасування", "повернення", "refund")):
        return True
    return mcc not in NON_REFUND_MCCS


@router.get("/accounts")
def list_accounts(tracked_only: bool = Query(default=False)) -> dict:
    """List accounts stored in SQLite."""
    with get_conn() as conn:
        sql = "SELECT id, name, type, currency_code, balance, credit_limit, masked_pan, is_tracked, is_demo, updated_at FROM accounts"
        if tracked_only:
            sql += " WHERE is_tracked = 1"
        sql += " ORDER BY is_demo ASC, currency_code DESC, name ASC"
        items = [row_to_dict(r) for r in conn.execute(sql).fetchall()]
        for item in items:
            item["is_tracked"] = bool(item["is_tracked"])
            item["is_demo"] = bool(item["is_demo"])
            code, symbol = CURRENCY_INFO.get(item["currency_code"], (str(item["currency_code"]), ""))
            item["currency_str"] = code
            item["currency_symbol"] = symbol
        return {"items": items}


@router.get("/sync/status")
def sync_status() -> dict:
    """Return current Monobank 60-second statement cooldown status."""
    with get_conn() as conn:
        remaining, last_sync_ts = get_sync_cooldown_remaining(conn)
        return {
            "cooldown_remaining_sec": remaining,
            "last_sync_at": last_sync_ts,
            "can_sync": remaining == 0,
        }


@router.post("/sync")
async def sync_account(payload: SyncRequest) -> Any:
    """Sync statement for an account from Monobank API respecting 60s rate limit."""
    with get_conn() as conn:
        token = (get_setting(conn, "monobank_token") or "").strip()
        if not token:
            raise HTTPException(
                status_code=400,
                detail="Токен Monobank не налаштовано. Вкажіть X-Token у Налаштуваннях.",
            )
        try:
            result = await sync_statement(
                conn=conn,
                token=token,
                account_id=payload.account_id,
                from_ts=payload.from_ts,
                to_ts=payload.to_ts,
            )
            return {"ok": True, **result}
        except MonobankRateLimitError as exc:
            return JSONResponse(
                status_code=429,
                content={"detail": exc.message, "retry_after": exc.retry_after},
            )
        except MonobankError as exc:
            raise HTTPException(status_code=exc.status_code, detail=exc.message) from exc


@router.get("/transactions")
def list_transactions(
    from_ts: int | None = Query(default=None),
    to_ts: int | None = Query(default=None),
    account_id: str = Query(default="all"),
    category: str = Query(default="all"),
    tx_type: str = Query(default="all"),
    search: str = Query(default=""),
    sort_by: str = Query(default="time"),
    sort_dir: str = Query(default="desc"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
) -> dict:
    """Filter, search, sort, and paginate transactions."""
    where_clauses = ["1=1"]
    params: list[Any] = []

    if account_id != "all":
        where_clauses.append("t.account_id = ?")
        params.append(account_id)
    else:
        where_clauses.append("a.is_tracked = 1")

    if from_ts is not None:
        where_clauses.append("t.time >= ?")
        params.append(from_ts)
    if to_ts is not None:
        where_clauses.append("t.time <= ?")
        params.append(to_ts)

    if category != "all":
        where_clauses.append("COALESCE(t.manual_category, t.auto_category) = ?")
        params.append(category)

    if tx_type == "expense":
        where_clauses.append("t.amount < 0")
    elif tx_type == "income":
        where_clauses.append("t.amount > 0")

    if search.strip():
        where_clauses.append("py_lower(t.description) LIKE ?")
        params.append(f"%{search.strip().lower()}%")

    where_sql = " AND ".join(where_clauses)
    order_col = "t.amount" if sort_by == "amount" else "t.time"
    order_dir = "ASC" if sort_dir.lower() == "asc" else "DESC"

    with get_conn() as conn:
        total_row = conn.execute(
            f"""
            SELECT COUNT(*) AS cnt
            FROM transactions t
            JOIN accounts a ON a.id = t.account_id
            WHERE {where_sql}
            """,
            params,
        ).fetchone()
        total = int(total_row["cnt"]) if total_row else 0

        rows = conn.execute(
            f"""
            SELECT
                t.id, t.account_id, a.name AS account_name,
                t.time, t.description, t.mcc, t.amount, t.operation_amount,
                t.currency_code, t.cashback_amount, t.balance, t.hold, t.comment,
                t.auto_category, t.manual_category,
                COALESCE(t.manual_category, t.auto_category) AS category,
                t.is_demo
            FROM transactions t
            JOIN accounts a ON a.id = t.account_id
            WHERE {where_sql}
            ORDER BY {order_col} {order_dir}, t.id DESC
            LIMIT ? OFFSET ?
            """,
            [*params, limit, offset],
        ).fetchall()

        items = []
        for r in rows:
            item = row_to_dict(r)
            item["hold"] = bool(item["hold"])
            item["is_demo"] = bool(item["is_demo"])
            code, symbol = CURRENCY_INFO.get(item["currency_code"], (str(item["currency_code"]), ""))
            item["currency_str"] = code
            item["currency_symbol"] = symbol
            items.append(item)

        return {"items": items, "total": total}


@router.patch("/transactions/{tx_id}/category")
def update_transaction_category(tx_id: str, payload: UpdateCategoryRequest) -> dict:
    """Manually override the category of a transaction."""
    if payload.category not in CATEGORIES:
        raise HTTPException(status_code=400, detail="Невідома категорія.")
    with get_conn() as conn:
        cur = conn.execute(
            "UPDATE transactions SET manual_category = ? WHERE id = ?",
            (payload.category, tx_id),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=404, detail="Транзакцію не знайдено.")
        return {"ok": True, "id": tx_id, "category": payload.category}


@router.get("/analytics")
def get_analytics(
    from_ts: int = Query(...),
    to_ts: int = Query(...),
    account_id: str = Query(default="all"),
    exclude_transfers: bool = Query(default=False),
    net_refunds: bool = Query(default=False),
) -> dict:
    """Compute dashboard summary metrics, daily chart series, and category breakdown."""
    with get_conn() as conn:
        if account_id != "all":
            acc_rows = conn.execute(
                "SELECT id, name, balance, currency_code FROM accounts WHERE id = ?",
                (account_id,),
            ).fetchall()
        else:
            acc_rows = conn.execute(
                "SELECT id, name, balance, currency_code FROM accounts WHERE is_tracked = 1"
            ).fetchall()

        if not acc_rows:
            return {
                "currency_code": 980,
                "currency_symbol": "₴",
                "currency_str": "UAH",
                "total_balance": 0,
                "extra_balances": [],
                "total_expense": 0,
                "total_income": 0,
                "avg_daily_expense": 0,
                "tx_count": 0,
                "daily_series": [],
                "by_category": [],
            }

        bal_by_curr: dict[int, int] = defaultdict(int)
        for a in acc_rows:
            bal_by_curr[int(a["currency_code"])] += int(a["balance"])

        primary_curr = 980 if 980 in bal_by_curr else int(acc_rows[0]["currency_code"])
        primary_code, primary_symbol = CURRENCY_INFO.get(primary_curr, (str(primary_curr), ""))
        extra_balances = [
            {
                "currency_code": c,
                "currency_str": CURRENCY_INFO.get(c, (str(c), ""))[0],
                "currency_symbol": CURRENCY_INFO.get(c, (str(c), ""))[1],
                "balance": b,
            }
            for c, b in bal_by_curr.items()
            if c != primary_curr
        ]

        params: list[Any] = [from_ts, to_ts]
        acc_sql = "AND a.is_tracked = 1"
        if account_id != "all":
            acc_sql = "AND t.account_id = ?"
            params.append(account_id)

        tx_rows = conn.execute(
            f"""
            SELECT
                t.time, t.description, t.mcc, t.amount, t.currency_code,
                COALESCE(t.manual_category, t.auto_category) AS category
            FROM transactions t
            JOIN accounts a ON a.id = t.account_id
            WHERE t.time >= ? AND t.time <= ? {acc_sql}
            """,
            params,
        ).fetchall()

        total_expense = 0
        total_income = 0
        daily_map: dict[str, dict[str, int]] = defaultdict(lambda: {"expense": 0, "income": 0})
        cat_map: dict[str, dict[str, int]] = defaultdict(lambda: {"amount": 0, "count": 0})
        primary_tx_count = 0

        for r in tx_rows:
            if int(r["currency_code"]) != primary_curr:
                continue
            primary_tx_count += 1
            amt = int(r["amount"])
            mcc = int(r["mcc"] or 0)
            desc = str(r["description"] or "")
            cat = str(r["category"])
            day_key = datetime.fromtimestamp(int(r["time"])).strftime("%Y-%m-%d")

            if exclude_transfers and _is_transfer(mcc, desc):
                continue

            if amt < 0:
                abs_amt = abs(amt)
                total_expense += abs_amt
                daily_map[day_key]["expense"] += abs_amt
                cat_map[cat]["amount"] += abs_amt
                cat_map[cat]["count"] += 1
            elif amt > 0:
                if net_refunds and _is_refund(mcc, desc):
                    total_expense = max(0, total_expense - amt)
                    daily_map[day_key]["expense"] = max(0, daily_map[day_key]["expense"] - amt)
                    if cat in cat_map:
                        cat_map[cat]["amount"] = max(0, cat_map[cat]["amount"] - amt)
                else:
                    total_income += amt
                    daily_map[day_key]["income"] += amt

        start_day = datetime.fromtimestamp(from_ts).replace(hour=0, minute=0, second=0, microsecond=0)
        end_day = datetime.fromtimestamp(min(to_ts, int(time.time()))).replace(
            hour=0, minute=0, second=0, microsecond=0
        )
        if end_day < start_day:
            end_day = start_day

        daily_series = []
        curr_ts = int(start_day.timestamp())
        end_ts_day = int(end_day.timestamp())
        days_count = 0
        while curr_ts <= end_ts_day and days_count < 366:
            dt = datetime.fromtimestamp(curr_ts)
            day_key = dt.strftime("%Y-%m-%d")
            label = dt.strftime("%d.%m")
            entry = daily_map.get(day_key, {"expense": 0, "income": 0})
            daily_series.append(
                {
                    "date": day_key,
                    "label": label,
                    "expense": round(entry["expense"] / 100.0, 2),
                    "income": round(entry["income"] / 100.0, 2),
                }
            )
            curr_ts += 86400
            days_count += 1

        days_span = max(1, len(daily_series))
        avg_daily_expense = total_expense // days_span

        by_category = []
        for cat_name, stats in cat_map.items():
            if stats["amount"] <= 0:
                continue
            pct = round((stats["amount"] * 100.0) / total_expense, 1) if total_expense > 0 else 0.0
            by_category.append(
                {
                    "category": cat_name,
                    "amount_minor": stats["amount"],
                    "amount": round(stats["amount"] / 100.0, 2),
                    "percent": pct,
                    "count": stats["count"],
                }
            )
        by_category.sort(key=lambda x: x["amount_minor"], reverse=True)

        return {
            "currency_code": primary_curr,
            "currency_str": primary_code,
            "currency_symbol": primary_symbol,
            "total_balance": bal_by_curr[primary_curr],
            "extra_balances": extra_balances,
            "total_expense": total_expense,
            "total_income": total_income,
            "avg_daily_expense": avg_daily_expense,
            "tx_count": len(tx_rows),
            "primary_tx_count": primary_tx_count,
            "daily_series": daily_series,
            "by_category": by_category,
        }
