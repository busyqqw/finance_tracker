"""Monobank Personal API client with 60s rate-limit guard and deduplication."""

from __future__ import annotations

import sqlite3
import time
from typing import Any

import httpx

from .config import (
    CURRENCY_INFO,
    MONOBANK_API_BASE,
    MONOBANK_COOLDOWN_SECONDS,
    MONOBANK_MAX_RANGE_SECONDS,
)
from .db import get_setting, set_setting
from .mcc import classify_transaction

ACCOUNT_TYPE_LABELS = {
    "black": "Чорна картка",
    "white": "Біла картка",
    "platinum": "Platinum",
    "iron": "Iron",
    "fop": "ФОП",
    "yellow": "Жовта картка",
    "eAid": "єПідтримка",
    "madeInUkraine": "Національний кешбек",
}


class MonobankError(Exception):
    """Base error for Monobank API integration."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


class MonobankRateLimitError(MonobankError):
    """Raised when the 60-second Monobank statement cooldown is active."""

    def __init__(self, retry_after: int, message: str | None = None) -> None:
        self.retry_after = max(1, int(retry_after))
        msg = message or f"Ліміт Monobank API: повторіть через {self.retry_after} с."
        super().__init__(msg, status_code=429)


def get_sync_cooldown_remaining(conn: sqlite3.Connection) -> tuple[int, int | None]:
    """Return (cooldown_remaining_sec, last_sync_ts) based on persisted SQLite state."""
    raw = get_setting(conn, "last_statement_sync_ts")
    if not raw:
        return 0, None
    try:
        last_ts = int(raw)
    except ValueError:
        return 0, None
    elapsed = int(time.time()) - last_ts
    remaining = max(0, MONOBANK_COOLDOWN_SECONDS - elapsed)
    return remaining, last_ts


def _format_account_name(acc: dict[str, Any]) -> str:
    acc_type = str(acc.get("type") or "card")
    label = ACCOUNT_TYPE_LABELS.get(acc_type, acc_type.capitalize())
    currency_code = int(acc.get("currencyCode") or 980)
    curr_code_str = CURRENCY_INFO.get(currency_code, (str(currency_code), ""))[0]
    masked_list = acc.get("maskedPan") or []
    suffix = ""
    if masked_list:
        pan = str(masked_list[0])
        suffix = f" · *{pan[-4:]}" if len(pan) >= 4 else f" · {pan}"
    return f"{label} ({curr_code_str}){suffix}"


async def fetch_and_store_client_info(conn: sqlite3.Connection, token: str) -> dict[str, Any]:
    """Fetch Monobank client info and upsert accounts into SQLite."""
    headers = {"X-Token": token.strip()}
    try:
        async with httpx.AsyncClient(timeout=20.0) as client:
            resp = await client.get(f"{MONOBANK_API_BASE}/personal/client-info", headers=headers)
    except httpx.RequestError as exc:
        raise MonobankError(f"Помилка мережі під час звернення до Monobank: {exc}", status_code=502) from exc

    if resp.status_code == 429:
        raise MonobankRateLimitError(60, "Monobank API повернув 429 Too Many Requests. Зачекайте 60 секунд.")
    if resp.status_code in (401, 403):
        raise MonobankError("Невірний або відкликаний токен Monobank (X-Token).", status_code=401)
    if resp.status_code >= 400:
        raise MonobankError(f"Помилка Monobank API ({resp.status_code}).", status_code=502)

    data = resp.json()
    now = int(time.time())
    accounts = data.get("accounts") or []

    existing_tracked: dict[str, int] = {}
    for row in conn.execute("SELECT id, is_tracked FROM accounts").fetchall():
        existing_tracked[row["id"]] = int(row["is_tracked"])

    saved_accounts: list[dict[str, Any]] = []
    for acc in accounts:
        acc_id = str(acc["id"])
        name = _format_account_name(acc)
        masked_list = acc.get("maskedPan") or []
        masked_pan = str(masked_list[0]) if masked_list else None
        default_tracked = (
            1
            if (acc.get("currencyCode") == 980 and acc.get("type") in ("black", "white", "platinum", "iron"))
            else 0
        )
        is_tracked = existing_tracked.get(acc_id, default_tracked)

        conn.execute(
            """
            INSERT INTO accounts (
                id, name, type, currency_code, balance, credit_limit,
                masked_pan, iban, is_tracked, is_demo, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
            ON CONFLICT(id) DO UPDATE SET
                name = excluded.name,
                type = excluded.type,
                currency_code = excluded.currency_code,
                balance = excluded.balance,
                credit_limit = excluded.credit_limit,
                masked_pan = excluded.masked_pan,
                iban = excluded.iban,
                is_demo = 0,
                updated_at = excluded.updated_at
            """,
            (
                acc_id,
                name,
                str(acc.get("type") or "card"),
                int(acc.get("currencyCode") or 980),
                int(acc.get("balance") or 0),
                int(acc.get("creditLimit") or 0),
                masked_pan,
                acc.get("iban"),
                is_tracked,
                now,
            ),
        )
        saved_accounts.append(
            {
                "id": acc_id,
                "name": name,
                "type": str(acc.get("type") or "card"),
                "currency_code": int(acc.get("currencyCode") or 980),
                "balance": int(acc.get("balance") or 0),
                "credit_limit": int(acc.get("creditLimit") or 0),
                "masked_pan": masked_pan,
                "is_tracked": bool(is_tracked),
            }
        )

    set_setting(conn, "monobank_token", token.strip())
    set_setting(conn, "monobank_client_name", str(data.get("name") or ""))
    set_setting(conn, "last_client_info_sync_ts", str(now))

    return {
        "client_name": data.get("name") or "",
        "accounts": saved_accounts,
    }


async def sync_statement(
    conn: sqlite3.Connection,
    token: str,
    account_id: str,
    from_ts: int,
    to_ts: int,
) -> dict[str, Any]:
    """Fetch Monobank statement for one account with 60s cooldown and deduplication."""
    remaining, _ = get_sync_cooldown_remaining(conn)
    if remaining > 0:
        raise MonobankRateLimitError(remaining)

    acc_row = conn.execute("SELECT id, is_demo, name FROM accounts WHERE id = ?", (account_id,)).fetchone()
    if acc_row is None:
        raise MonobankError("Обраний рахунок не знайдено.", status_code=404)
    if acc_row["is_demo"]:
        raise MonobankError("Демо-рахунок не можна синхронізувати з Monobank API.", status_code=400)

    now = int(time.time())
    clamped_to = min(to_ts, now)
    clamped_from = max(from_ts, clamped_to - MONOBANK_MAX_RANGE_SECONDS)
    if clamped_from >= clamped_to:
        clamped_from = clamped_to - 7 * 86400

    set_setting(conn, "last_statement_sync_ts", str(now))
    conn.commit()

    url = f"{MONOBANK_API_BASE}/personal/statement/{account_id}/{clamped_from}/{clamped_to}"
    headers = {"X-Token": token.strip()}
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.get(url, headers=headers)
    except httpx.RequestError as exc:
        raise MonobankError(f"Помилка мережі під час запиту виписки Monobank: {exc}", status_code=502) from exc

    if resp.status_code == 429:
        set_setting(conn, "last_statement_sync_ts", str(int(time.time())))
        conn.commit()
        raise MonobankRateLimitError(60, "Monobank API повернув 429 Too Many Requests. Зачекайте 60 секунд.")
    if resp.status_code in (401, 403):
        raise MonobankError("Токен Monobank недійсний або відхилений.", status_code=401)
    if resp.status_code >= 400:
        raise MonobankError(f"Помилка виписки Monobank ({resp.status_code}).", status_code=502)

    items = resp.json()
    if not isinstance(items, list):
        items = []

    inserted = 0
    updated = 0
    existing_ids = {
        row["id"]
        for row in conn.execute("SELECT id FROM transactions WHERE account_id = ?", (account_id,)).fetchall()
    }

    latest_balance: int | None = None
    latest_time = -1

    for tx in items:
        tx_id = str(tx["id"])
        tx_time = int(tx["time"])
        desc = str(tx.get("description") or "")
        mcc = int(tx.get("mcc") or 0)
        orig_mcc = int(tx.get("originalMcc") or mcc)
        amount = int(tx.get("amount") or 0)
        op_amount = int(tx.get("operationAmount") or amount)
        curr_code = int(tx.get("currencyCode") or 980)
        comm_rate = int(tx.get("commissionRate") or 0)
        cashback = int(tx.get("cashbackAmount") or 0)
        balance = int(tx.get("balance") or 0)
        hold = 1 if tx.get("hold") else 0
        comment = tx.get("comment")
        counter_name = tx.get("counterName")
        auto_cat = classify_transaction(mcc, desc)

        if tx_time >= latest_time:
            latest_time = tx_time
            latest_balance = balance

        if tx_id in existing_ids:
            updated += 1
        else:
            inserted += 1

        conn.execute(
            """
            INSERT INTO transactions (
                id, account_id, time, description, mcc, original_mcc,
                amount, operation_amount, currency_code, commission_rate,
                cashback_amount, balance, hold, comment, counter_name,
                auto_category, manual_category, is_demo
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, 0)
            ON CONFLICT(id) DO UPDATE SET
                time = excluded.time,
                description = excluded.description,
                mcc = excluded.mcc,
                original_mcc = excluded.original_mcc,
                amount = excluded.amount,
                operation_amount = excluded.operation_amount,
                currency_code = excluded.currency_code,
                commission_rate = excluded.commission_rate,
                cashback_amount = excluded.cashback_amount,
                balance = excluded.balance,
                hold = excluded.hold,
                comment = excluded.comment,
                counter_name = excluded.counter_name,
                auto_category = excluded.auto_category
            """,
            (
                tx_id,
                account_id,
                tx_time,
                desc,
                mcc,
                orig_mcc,
                amount,
                op_amount,
                curr_code,
                comm_rate,
                cashback,
                balance,
                hold,
                comment,
                counter_name,
                auto_cat,
            ),
        )

    if latest_balance is not None:
        conn.execute(
            "UPDATE accounts SET balance = ?, updated_at = ? WHERE id = ?",
            (latest_balance, int(time.time()), account_id),
        )

    return {
        "account_id": account_id,
        "account_name": acc_row["name"],
        "fetched": len(items),
        "inserted": inserted,
        "updated": updated,
        "from_ts": clamped_from,
        "to_ts": clamped_to,
        "cooldown_remaining_sec": MONOBANK_COOLDOWN_SECONDS,
    }
