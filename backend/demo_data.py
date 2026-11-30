"""Realistic Ukrainian demo dataset generator for testing without a Monobank token."""

from __future__ import annotations

import random
import sqlite3
import time

from .mcc import classify_transaction


def load_demo_transactions(conn: sqlite3.Connection) -> dict[str, int]:
    """Populate SQLite with 3 realistic demo accounts and ~120 transactions over 60 days."""
    clear_demo_data(conn)

    now = int(time.time())
    rng = random.Random(42)

    demo_accounts = [
        ("demo_black_uah", "Чорна картка (UAH) · *4412", "black", 980, 0, 5000000, "537541******4412"),
        ("demo_white_uah", "Біла картка (UAH) · *8821", "white", 980, 0, 0, "537541******8821"),
        ("demo_usd", "USD картка (USD) · *1093", "black", 840, 0, 0, "444111******1093"),
    ]

    for acc_id, name, acc_type, curr, bal, credit_lim, pan in demo_accounts:
        conn.execute(
            """
            INSERT INTO accounts (
                id, name, type, currency_code, balance, credit_limit,
                masked_pan, iban, is_tracked, is_demo, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, NULL, 1, 1, ?)
            """,
            (acc_id, name, acc_type, curr, bal, credit_lim, pan, now),
        )

    uah_merchants = [
        ("demo_black_uah", "Сільпо", 5411, 24000, 145000, False),
        ("demo_black_uah", "АТБ-Маркет", 5411, 15000, 72000, False),
        ("demo_black_uah", "Novus", 5411, 31000, 128000, False),
        ("demo_black_uah", "Glovo", 5814, 28000, 69000, False),
        ("demo_black_uah", "Bolt Food", 5814, 25000, 62000, False),
        ("demo_black_uah", "Aroma Kava", 5814, 8500, 16500, False),
        ("demo_black_uah", "One Love Coffee", 5812, 12000, 29000, False),
        ("demo_black_uah", "Milk Bar", 5812, 42000, 98000, False),
        ("demo_black_uah", "Bolt", 4121, 11000, 34000, False),
        ("demo_black_uah", "Uklon", 4121, 9500, 29000, False),
        ("demo_black_uah", "WOG Паливо", 5541, 110000, 220000, False),
        ("demo_black_uah", "Аптека АНЦ", 5912, 18000, 86000, False),
        ("demo_black_uah", "Аптека Доброго Дня", 5912, 22000, 74000, False),
        ("demo_black_uah", "Multiplex Кіно", 7832, 32000, 64000, False),
        ("demo_black_uah", "Rozetka", 5311, 45000, 240000, False),
        ("demo_white_uah", "Переказ на картку", 4829, 50000, 250000, False),
        ("demo_white_uah", "Comfy Техніка", 5732, 120000, 390000, False),
    ]

    raw_events: list[tuple[str, int, str, int, int, int, str | None]] = []

    for days_ago, desc, amt in [
        (55, "Зарплата ТОВ «Техно Софт»", 6850000),
        (38, "Переказ від клієнта (Фриланс)", 1850000),
        (25, "Зарплата ТОВ «Техно Софт»", 6850000),
        (10, "Переказ від Олександр М.", 450000),
        (4, "Кешбек Monobank", 48200),
    ]:
        ts = now - days_ago * 86400 + rng.randint(36000, 54000)
        raw_events.append(("demo_white_uah", ts, desc, 4829, amt, 980, None))

    for days_ago in (54, 40, 24, 12, 3):
        ts = now - days_ago * 86400 + 60000
        raw_events.append(("demo_white_uah", ts, "Переказ на Чорну картку", 4829, -1500000, 980, None))
        raw_events.append(("demo_black_uah", ts + 5, "Поповнення з Білої картки", 4829, 1500000, 980, None))

    subscriptions = [
        ("demo_black_uah", "Spotify AB", 5815, -19900, 980, 12),
        ("demo_black_uah", "Spotify AB", 5815, -19900, 980, 42),
        ("demo_black_uah", "Netflix.com", 5815, -36000, 980, 7),
        ("demo_black_uah", "Netflix.com", 5815, -36000, 980, 37),
        ("demo_black_uah", "YouTube Premium", 5815, -14900, 980, 19),
        ("demo_black_uah", "YouTube Premium", 5815, -14900, 980, 49),
        ("demo_black_uah", "Apple.com/bill iCloud+", 5817, -11000, 980, 15),
        ("demo_black_uah", "Apple.com/bill iCloud+", 5817, -11000, 980, 45),
        ("demo_usd", "OpenAI *ChatGPT Plus", 5817, -2000, 840, 8),
        ("demo_usd", "OpenAI *ChatGPT Plus", 5817, -2000, 840, 38),
        ("demo_usd", "JetBrains All Products", 7372, -2890, 840, 22),
    ]
    for acc_id, desc, mcc, amt, curr, days_ago in subscriptions:
        ts = now - days_ago * 86400 + rng.randint(28000, 40000)
        raw_events.append((acc_id, ts, desc, mcc, amt, curr, "Регулярне списання"))

    for days_ago in (16, 46):
        raw_events.append(("demo_white_uah", now - days_ago * 86400 + 36000, "YASNO Електроенергія", 4900, -142000, 980, None))
        raw_events.append(("demo_white_uah", now - (days_ago - 1) * 86400 + 39000, "Київстар Домашній Інтернет", 4814, -35000, 980, None))
        raw_events.append(("demo_white_uah", now - (days_ago - 2) * 86400 + 42000, "Комунальні послуги ОСББ", 4900, -285000, 980, None))

    raw_events.append(("demo_usd", now - 50 * 86400, "Upwork Escrow Withdrawal", 4829, 120000, 840, None))
    raw_events.append(("demo_usd", now - 20 * 86400, "Upwork Escrow Withdrawal", 4829, 95000, 840, None))
    raw_events.append(("demo_usd", now - 14 * 86400, "Amazon Web Services", 7372, -4250, 840, None))
    raw_events.append(("demo_usd", now - 5 * 86400, "Steam Games", 5816, -2999, 840, None))

    for _ in range(88):
        days_ago = rng.randint(0, 59)
        hour_offset = rng.randint(28800, 79200)
        ts = now - days_ago * 86400 - (now % 86400) + hour_offset
        if ts > now:
            ts -= 86400
        acc_id, desc, mcc, min_m, max_m, is_inc = rng.choice(uah_merchants)
        amt = rng.randint(min_m // 100, max_m // 100) * 100
        amt = amt if is_inc else -amt
        raw_events.append((acc_id, ts, desc, mcc, amt, 980, None))

    raw_events.append(("demo_black_uah", now - 6 * 86400 + 51000, "Apple Store — AirPods Pro", 5732, -1049900, 980, "Спонтанна покупка"))
    raw_events.append(("demo_black_uah", now - 18 * 86400 + 62000, "Ресторан «Прага»", 5812, -385000, 980, "День народження"))

    starting_balances = {
        "demo_black_uah": 1850000,
        "demo_white_uah": 3200000,
        "demo_usd": 145000,
    }

    by_account: dict[str, list[tuple[str, int, str, int, int, int, str | None]]] = {
        k: [] for k in starting_balances
    }
    for ev in raw_events:
        by_account[ev[0]].append(ev)

    tx_count = 0
    for acc_id, events in by_account.items():
        events.sort(key=lambda x: x[1])
        running_bal = starting_balances[acc_id]
        for idx, (_, ts, desc, mcc, amount, curr, comment) in enumerate(events):
            running_bal += amount
            tx_id = f"demo_{acc_id}_{idx}_{ts}"
            auto_cat = classify_transaction(mcc, desc)
            conn.execute(
                """
                INSERT INTO transactions (
                    id, account_id, time, description, mcc, original_mcc,
                    amount, operation_amount, currency_code, commission_rate,
                    cashback_amount, balance, hold, comment, counter_name,
                    auto_category, manual_category, is_demo
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, 0, ?, NULL, ?, NULL, 1)
                """,
                (
                    tx_id,
                    acc_id,
                    ts,
                    desc,
                    mcc,
                    mcc,
                    amount,
                    amount,
                    curr,
                    running_bal,
                    comment,
                    auto_cat,
                ),
            )
            tx_count += 1

        conn.execute(
            "UPDATE accounts SET balance = ?, updated_at = ? WHERE id = ?",
            (running_bal, now, acc_id),
        )

    return {"accounts": len(demo_accounts), "transactions": tx_count}


def clear_demo_data(conn: sqlite3.Connection) -> dict[str, int]:
    """Remove all demo accounts and demo transactions."""
    cur_tx = conn.execute("DELETE FROM transactions WHERE is_demo = 1")
    cur_acc = conn.execute("DELETE FROM accounts WHERE is_demo = 1")
    return {
        "deleted_accounts": cur_acc.rowcount,
        "deleted_transactions": cur_tx.rowcount,
    }
