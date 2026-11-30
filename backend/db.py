"""SQLite database initialization, migrations, and helper queries."""

from __future__ import annotations

import sqlite3
import time
from contextlib import contextmanager
from typing import Any, Iterator

from .config import DATA_DIR, DB_PATH, DEFAULT_GEMINI_MODEL, LEGACY_CATEGORY_MAP


def _migrate_legacy_ru_to_uk(conn: sqlite3.Connection) -> None:
    """Idempotently migrate Russian category labels and card names to Ukrainian."""
    for old_cat, new_cat in LEGACY_CATEGORY_MAP.items():
        if old_cat == new_cat:
            continue
        conn.execute(
            "UPDATE transactions SET auto_category = ? WHERE auto_category = ?",
            (new_cat, old_cat),
        )
        conn.execute(
            "UPDATE transactions SET manual_category = ? WHERE manual_category = ?",
            (new_cat, old_cat),
        )

    name_replacements = [
        ("Чёрная карта", "Чорна картка"),
        ("Белая карта", "Біла картка"),
        ("Жёлтая карта", "Жовта картка"),
    ]
    for old_name, new_name in name_replacements:
        conn.execute(
            "UPDATE accounts SET name = REPLACE(name, ?, ?) WHERE name LIKE ?",
            (old_name, new_name, f"%{old_name}%"),
        )


def init_db() -> None:
    """Create database directory, tables, indexes, and run idempotent migrations."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with get_conn() as conn:
        conn.executescript(
            """
            PRAGMA journal_mode=WAL;
            PRAGMA foreign_keys=ON;

            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS accounts (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                type TEXT NOT NULL,
                currency_code INTEGER NOT NULL,
                balance INTEGER NOT NULL,
                credit_limit INTEGER NOT NULL DEFAULT 0,
                masked_pan TEXT,
                iban TEXT,
                is_tracked INTEGER NOT NULL DEFAULT 1,
                is_demo INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS transactions (
                id TEXT PRIMARY KEY,
                account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
                time INTEGER NOT NULL,
                description TEXT NOT NULL,
                mcc INTEGER NOT NULL DEFAULT 0,
                original_mcc INTEGER NOT NULL DEFAULT 0,
                amount INTEGER NOT NULL,
                operation_amount INTEGER NOT NULL,
                currency_code INTEGER NOT NULL,
                commission_rate INTEGER NOT NULL DEFAULT 0,
                cashback_amount INTEGER NOT NULL DEFAULT 0,
                balance INTEGER NOT NULL,
                hold INTEGER NOT NULL DEFAULT 0,
                comment TEXT,
                counter_name TEXT,
                auto_category TEXT NOT NULL,
                manual_category TEXT,
                is_demo INTEGER NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS idx_transactions_account_time
                ON transactions(account_id, time DESC);

            CREATE INDEX IF NOT EXISTS idx_transactions_time
                ON transactions(time DESC);

            CREATE TABLE IF NOT EXISTS ai_analyses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                account_id TEXT,
                period_from INTEGER NOT NULL,
                period_to INTEGER NOT NULL,
                model TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );

            CREATE TABLE IF NOT EXISTS ai_chat_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at INTEGER NOT NULL
            );
            """
        )
        if get_setting(conn, "gemini_model") is None:
            set_setting(conn, "gemini_model", DEFAULT_GEMINI_MODEL)
        _migrate_legacy_ru_to_uk(conn)


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    """Yield a configured SQLite connection with automatic commit/rollback."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.create_function("py_lower", 1, lambda s: s.lower() if s is not None else "")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def get_setting(conn: sqlite3.Connection, key: str, default: str | None = None) -> str | None:
    """Read a setting value by key."""
    row = conn.execute("SELECT value FROM settings WHERE key = ?", (key,)).fetchone()
    return row["value"] if row is not None else default


def set_setting(conn: sqlite3.Connection, key: str, value: str) -> None:
    """Insert or update a setting value."""
    now = int(time.time())
    conn.execute(
        """
        INSERT INTO settings (key, value, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
            value = excluded.value,
            updated_at = excluded.updated_at
        """,
        (key, value, now),
    )


def mask_secret(secret: str | None) -> str:
    """Return a masked representation of an API token/key for UI display."""
    if not secret:
        return ""
    if len(secret) <= 6:
        return "•" * len(secret)
    return f"{'•' * 8}{secret[-4:]}"


def row_to_dict(row: sqlite3.Row) -> dict[str, Any]:
    """Convert a sqlite3.Row object to a plain dictionary."""
    return {k: row[k] for k in row.keys()}
