"""AI financial analytics and chat powered by Google Gemini (google-genai)."""

from __future__ import annotations

import re
import sqlite3
import time
from collections import defaultdict
from datetime import datetime
from typing import Any

from google import genai

from .config import CURRENCY_INFO, DEFAULT_GEMINI_MODEL
from .db import get_setting


class GeminiServiceError(Exception):
    """Error raised when Gemini configuration or API call fails."""

    def __init__(self, message: str, status_code: int = 400) -> None:
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _format_minor(amount_minor: int, currency_code: int) -> str:
    code, symbol = CURRENCY_INFO.get(currency_code, (str(currency_code), ""))
    val = amount_minor / 100.0
    return f"{val:,.2f} {symbol or code}".replace(",", " ")


def _sanitize_account_label(name: str) -> str:
    """Strip masked PAN last-4 digits before sending account names to Gemini."""
    return re.sub(r"\s*·\s*\*\d{4}", "", name).strip()


def _sanitize_description(desc: str) -> str:
    """Mask card number patterns inside descriptions before sending to Gemini."""
    return re.sub(r"\b\d{4,6}\*{4,}\d{4}\b", "Картка ****", desc).strip()


def _sanitize_gemini_error(exc: Exception) -> str:
    """Return a concise, safe error message without raw headers or keys."""
    raw = str(exc)
    cleaned = re.sub(r"AIza[0-9A-Za-z\-_]{10,}", "***", raw)
    return cleaned[:240]


def _get_gemini_credentials(conn: sqlite3.Connection) -> tuple[str, str]:
    api_key = get_setting(conn, "gemini_api_key")
    if not api_key:
        raise GeminiServiceError(
            "Ключ Gemini API не задано. Додайте його в розділі «Налаштування».",
            status_code=400,
        )
    model = get_setting(conn, "gemini_model") or DEFAULT_GEMINI_MODEL
    return api_key.strip(), model.strip()


def test_gemini_key(api_key: str, model: str) -> dict[str, Any]:
    """Verify Gemini API key and model availability with a minimal prompt."""
    if not api_key.strip():
        raise GeminiServiceError("Введіть ключ Gemini API для перевірки.", status_code=400)
    started = time.perf_counter()
    try:
        client = genai.Client(api_key=api_key.strip())
        response = client.models.generate_content(
            model=model.strip() or DEFAULT_GEMINI_MODEL,
            contents="Відповідай одним словом: OK",
        )
        latency_ms = int((time.perf_counter() - started) * 1000)
        text = (response.text or "").strip()
        return {
            "ok": True,
            "model": model.strip() or DEFAULT_GEMINI_MODEL,
            "latency_ms": latency_ms,
            "reply": text[:120],
        }
    except Exception as exc:
        raise GeminiServiceError(
            f"Помилка перевірки Gemini API: {_sanitize_gemini_error(exc)}",
            status_code=400,
        ) from exc


def _build_period_summary(
    conn: sqlite3.Connection,
    from_ts: int,
    to_ts: int,
    account_id: str | None,
) -> dict[str, Any]:
    params: list[Any] = [from_ts, to_ts]
    if account_id and account_id != "all":
        acc_filter = " AND t.account_id = ?"
        params.append(account_id)
    else:
        acc_filter = " AND a.is_tracked = 1"

    rows = conn.execute(
        f"""
        SELECT
            t.id, t.time, t.description, t.mcc, t.amount, t.currency_code,
            COALESCE(t.manual_category, t.auto_category) AS category
        FROM transactions t
        JOIN accounts a ON a.id = t.account_id
        WHERE t.time >= ? AND t.time <= ? {acc_filter}
        ORDER BY t.time DESC
        """,
        params,
    ).fetchall()

    if not rows:
        return {"count": 0}

    currency_stats: dict[int, dict[str, Any]] = {}
    daily_spend: dict[tuple[int, str], int] = defaultdict(int)
    merchant_stats: dict[tuple[int, str], dict[str, Any]] = {}
    category_stats: dict[tuple[int, str], dict[str, Any]] = {}
    large_expenses: list[dict[str, Any]] = []

    for r in rows:
        curr = int(r["currency_code"])
        amt = int(r["amount"])
        cat = str(r["category"])
        desc = _sanitize_description(str(r["description"]))
        ts = int(r["time"])
        day_str = datetime.fromtimestamp(ts).strftime("%Y-%m-%d")

        if curr not in currency_stats:
            currency_stats[curr] = {"income": 0, "expense": 0, "tx_count": 0}
        currency_stats[curr]["tx_count"] += 1

        if amt > 0:
            currency_stats[curr]["income"] += amt
        elif amt < 0:
            abs_amt = abs(amt)
            currency_stats[curr]["expense"] += abs_amt
            daily_spend[(curr, day_str)] += abs_amt

            cat_key = (curr, cat)
            if cat_key not in category_stats:
                category_stats[cat_key] = {"amount": 0, "count": 0}
            category_stats[cat_key]["amount"] += abs_amt
            category_stats[cat_key]["count"] += 1

            m_key = (curr, desc)
            if m_key not in merchant_stats:
                merchant_stats[m_key] = {"amount": 0, "count": 0, "category": cat}
            merchant_stats[m_key]["amount"] += abs_amt
            merchant_stats[m_key]["count"] += 1

            large_expenses.append(
                {
                    "date": day_str,
                    "description": desc,
                    "category": cat,
                    "amount": abs_amt,
                    "currency_code": curr,
                }
            )

    days_span = max(1, int((to_ts - from_ts) / 86400) + 1)

    recurring = []
    for (curr, desc), info in merchant_stats.items():
        if info["count"] >= 2:
            recurring.append(
                {
                    "description": desc,
                    "category": info["category"],
                    "count": info["count"],
                    "total": _format_minor(info["amount"], curr),
                    "avg_ticket": _format_minor(info["amount"] // info["count"], curr),
                }
            )
    recurring.sort(key=lambda x: x["count"], reverse=True)

    top_merchants = sorted(
        [
            {
                "description": desc,
                "category": info["category"],
                "count": info["count"],
                "total": _format_minor(info["amount"], curr),
                "_raw": info["amount"],
            }
            for (curr, desc), info in merchant_stats.items()
        ],
        key=lambda x: x["_raw"],
        reverse=True,
    )[:15]

    top_categories = []
    for (curr, cat), info in category_stats.items():
        total_exp = max(1, currency_stats[curr]["expense"])
        pct = round(info["amount"] * 100.0 / total_exp, 1)
        top_categories.append(
            {
                "category": cat,
                "amount": _format_minor(info["amount"], curr),
                "percent": pct,
                "count": info["count"],
                "_raw": info["amount"],
            }
        )
    top_categories.sort(key=lambda x: x["_raw"], reverse=True)

    anomalies = []
    for curr, st in currency_stats.items():
        avg_daily = st["expense"] / days_span
        if avg_daily <= 0:
            continue
        curr_days = [
            (day, amt)
            for (c, day), amt in daily_spend.items()
            if c == curr and amt > avg_daily * 2.0
        ]
        curr_days.sort(key=lambda x: x[1], reverse=True)
        for day, amt in curr_days[:5]:
            anomalies.append(
                f"{day}: витрачено {_format_minor(amt, curr)} (середнє за день: {_format_minor(int(avg_daily), curr)})"
            )

    large_expenses.sort(key=lambda x: x["amount"], reverse=True)
    top_large = [
        f"{item['date']} | {item['description']} ({item['category']}): {_format_minor(item['amount'], item['currency_code'])}"
        for item in large_expenses[:10]
    ]

    totals_lines = []
    for curr, st in currency_stats.items():
        avg_d = st["expense"] // days_span
        totals_lines.append(
            f"Валюта {CURRENCY_INFO.get(curr, (str(curr), ''))[0]}: "
            f"Доходи={_format_minor(st['income'], curr)}, "
            f"Витрати={_format_minor(st['expense'], curr)}, "
            f"Середні витрати/день={_format_minor(avg_d, curr)}"
        )

    return {
        "count": len(rows),
        "days_span": days_span,
        "totals_lines": totals_lines,
        "top_categories": top_categories,
        "top_merchants": top_merchants,
        "recurring": recurring[:15],
        "anomalies": anomalies,
        "top_large": top_large,
    }


def analyze_period(
    conn: sqlite3.Connection,
    from_ts: int,
    to_ts: int,
    account_id: str | None = None,
) -> dict[str, Any]:
    """Run structured Gemini analysis over aggregated transactions for the selected period."""
    api_key, model = _get_gemini_credentials(conn)
    summary = _build_period_summary(conn, from_ts, to_ts, account_id)

    if summary["count"] == 0:
        raise GeminiServiceError(
            "За обраний період немає транзакцій для аналізу. Синхронізуйте рахунок або завантажте демо-дані.",
            status_code=400,
        )

    from_str = datetime.fromtimestamp(from_ts).strftime("%Y-%m-%d")
    to_str = datetime.fromtimestamp(to_ts).strftime("%Y-%m-%d")

    categories_text = "\n".join(
        f"- {c['category']}: {c['amount']} ({c['percent']}%, операцій: {c['count']})"
        for c in summary["top_categories"]
    )
    merchants_text = "\n".join(
        f"- {m['description']} [{m['category']}]: {m['total']} ({m['count']} разів)"
        for m in summary["top_merchants"]
    )
    recurring_text = "\n".join(
        f"- {r['description']} [{r['category']}]: {r['count']} списань, сума {r['total']}, середній чек {r['avg_ticket']}"
        for r in summary["recurring"]
    ) or "Повторюваних списань не виявлено."
    anomalies_text = "\n".join(f"- {a}" for a in summary["anomalies"]) or "Помітних денних викидів (>2x від середнього) немає."
    large_text = "\n".join(f"- {l}" for l in summary["top_large"])

    prompt = f"""Ти — прагматичний фінансовий аналітик. Проаналізуй агреговані особисті фінанси за період {from_str} — {to_str} ({summary['days_span']} днів, {summary['count']} операцій).

ПІДСУМКИ:
{chr(10).join(summary['totals_lines'])}

ВИТРАТИ ЗА КАТЕГОРІЯМИ:
{categories_text}

ТОП МЕРЧАНТИ:
{merchants_text}

ПОВТОРЮВАНІ ТА ЧАСТІ СПИСАННЯ:
{recurring_text}

НАЙБІЛЬШІ ВИТРАТИ:
{large_text}

ДЕННІ АНОМАЛІЇ:
{anomalies_text}

Сформуй чіткий, конкретний звіт природною українською мовою БЕЗ вступів, привітань і води. Опирайся лише на передані цифри й назви. Обов'язково використовуй рівно ці 4 розділи у форматі Markdown:

### 1. Головні витоки коштів
(конкретні категорії та мерчанти із сумами й часткою від витрат)

### 2. Виявлені регулярні підписки та дрібні часті витрати
(перелічи підписки й часті дрібні витрати на кшталт кави/таксі/доставки з їхньою підсумковою вартістю за період)

### 3. Аномалії порівняно із середнім темпом витрат
(які дні та покупки вибилися із середнього денного темпу, з конкретними сумами)

### 4. 3 конкретні дії для економії наступного місяця
(3 пронумеровані практичні кроки з оцінкою потенційної економії в цифрах)
"""

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(model=model, contents=prompt)
        content = (response.text or "").strip()
    except Exception as exc:
        raise GeminiServiceError(
            f"Помилка запиту до Gemini ({model}): {_sanitize_gemini_error(exc)}",
            status_code=502,
        ) from exc

    if not content:
        raise GeminiServiceError("Gemini повернув порожню відповідь.", status_code=502)

    now = int(time.time())
    cur = conn.execute(
        """
        INSERT INTO ai_analyses (account_id, period_from, period_to, model, content, created_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (None if not account_id or account_id == "all" else account_id, from_ts, to_ts, model, content, now),
    )

    return {
        "id": cur.lastrowid,
        "account_id": account_id or "all",
        "period_from": from_ts,
        "period_to": to_ts,
        "model": model,
        "content": content,
        "created_at": now,
    }


def _expand_query_terms(question: str) -> list[str]:
    """Expand common Ukrainian/Russian financial keywords to merchant/category search terms."""
    q = question.lower()
    terms = set(re.findall(r"[a-zа-яіїєґ0-9]{3,}", q))
    synonym_groups = [
        ("кав", ["coffee", "aroma", "starbucks", "кав", "коф", "one love", "espresso"]),
        ("коф", ["coffee", "aroma", "starbucks", "кав", "коф", "one love", "espresso"]),
        ("достав", ["glovo", "bolt food", "raketa", "достав", "dostavka", "sushi", "pizza"]),
        ("такс", ["bolt", "uklon", "uber", "такс"]),
        ("підпис", ["spotify", "netflix", "youtube", "apple", "icloud", "openai", "chatgpt", "jetbrains", "підпис"]),
        ("продукт", ["сільпо", "атб", "novus", "фора", "близенько", "продукт", "маркет"]),
        ("аптек", ["аптек", "фарм", "здоров"]),
        ("комунал", ["yasno", "київстар", "vodafone", "вод", "газ", "електроенерг", "комунал", "осбб", "інтернет"]),
    ]
    for trigger, expansions in synonym_groups:
        if trigger in q:
            terms.update(expansions)
    return list(terms)[:20]


def _build_chat_context(
    conn: sqlite3.Connection,
    question: str,
    account_id: str | None,
) -> str:
    """Build compact, privacy-safe SQLite context using tracked accounts only."""
    if account_id and account_id != "all":
        acc_filter = "AND t.account_id = ?"
        params: list[Any] = [account_id]
        accounts = conn.execute(
            "SELECT name, balance, currency_code FROM accounts WHERE id = ?",
            (account_id,),
        ).fetchall()
    else:
        acc_filter = "AND a.is_tracked = 1"
        params = []
        accounts = conn.execute(
            "SELECT name, balance, currency_code FROM accounts WHERE is_tracked = 1"
        ).fetchall()

    acc_lines = [
        f"- {_sanitize_account_label(a['name'])}: баланс {_format_minor(a['balance'], a['currency_code'])}"
        for a in accounts
    ]

    monthly_rows = conn.execute(
        f"""
        SELECT
            strftime('%Y-%m', t.time, 'unixepoch', 'localtime') AS ym,
            t.currency_code,
            SUM(CASE WHEN t.amount > 0 THEN t.amount ELSE 0 END) AS inc,
            SUM(CASE WHEN t.amount < 0 THEN ABS(t.amount) ELSE 0 END) AS exp,
            COUNT(*) AS cnt
        FROM transactions t
        JOIN accounts a ON a.id = t.account_id
        WHERE 1=1 {acc_filter}
        GROUP BY ym, t.currency_code
        ORDER BY ym DESC
        LIMIT 18
        """,
        params,
    ).fetchall()
    monthly_lines = [
        f"- {r['ym']} ({CURRENCY_INFO.get(r['currency_code'], ('', ''))[0]}): доходи {_format_minor(r['inc'], r['currency_code'])}, витрати {_format_minor(r['exp'], r['currency_code'])}, операцій {r['cnt']}"
        for r in monthly_rows
    ]

    since_90 = int(time.time()) - 90 * 86400
    cat_rows = conn.execute(
        f"""
        SELECT
            COALESCE(t.manual_category, t.auto_category) AS cat,
            t.currency_code,
            SUM(ABS(t.amount)) AS total_exp,
            COUNT(*) AS cnt
        FROM transactions t
        JOIN accounts a ON a.id = t.account_id
        WHERE t.amount < 0 AND t.time >= ? {acc_filter}
        GROUP BY cat, t.currency_code
        ORDER BY total_exp DESC
        """,
        [since_90, *params],
    ).fetchall()
    cat_lines = [
        f"- {r['cat']}: {_format_minor(r['total_exp'], r['currency_code'])} ({r['cnt']} операцій)"
        for r in cat_rows
    ]

    merch_rows = conn.execute(
        f"""
        SELECT
            t.description,
            COALESCE(t.manual_category, t.auto_category) AS cat,
            t.currency_code,
            SUM(ABS(t.amount)) AS total_exp,
            COUNT(*) AS cnt
        FROM transactions t
        JOIN accounts a ON a.id = t.account_id
        WHERE t.amount < 0 AND t.time >= ? {acc_filter}
        GROUP BY t.description, cat, t.currency_code
        ORDER BY total_exp DESC
        LIMIT 30
        """,
        [since_90, *params],
    ).fetchall()
    merch_lines = [
        f"- {_sanitize_description(r['description'])} [{r['cat']}]: {_format_minor(r['total_exp'], r['currency_code'])} ({r['cnt']} разів)"
        for r in merch_rows
    ]

    terms = _expand_query_terms(question)
    matched_lines: list[str] = []
    if terms:
        all_rows = conn.execute(
            f"""
            SELECT
                t.time, t.description, t.amount, t.currency_code,
                COALESCE(t.manual_category, t.auto_category) AS cat
            FROM transactions t
            JOIN accounts a ON a.id = t.account_id
            WHERE 1=1 {acc_filter}
            ORDER BY t.time DESC
            LIMIT 600
            """,
            params,
        ).fetchall()
        matched_totals: dict[int, int] = defaultdict(int)
        for r in all_rows:
            clean_desc = _sanitize_description(r["description"])
            haystack = f"{clean_desc} {r['cat']}".lower()
            if any(term in haystack for term in terms):
                day = datetime.fromtimestamp(r["time"]).strftime("%Y-%m-%d")
                matched_lines.append(
                    f"- {day} | {clean_desc} [{r['cat']}]: {_format_minor(r['amount'], r['currency_code'])}"
                )
                if r["amount"] < 0:
                    matched_totals[r["currency_code"]] += abs(r["amount"])
                if len(matched_lines) >= 50:
                    break
        if matched_totals:
            sums = ", ".join(_format_minor(v, c) for c, v in matched_totals.items())
            matched_lines.insert(0, f"Сума знайдених витрат за збігами (до 50 останніх): {sums}")

    today_str = datetime.now().strftime("%Y-%m-%d")
    return f"""Сьогодні: {today_str}

РАХУНКИ:
{chr(10).join(acc_lines) or 'Немає відстежуваних рахунків'}

ПІДСУМКИ ЗА МІСЯЦЯМИ:
{chr(10).join(monthly_lines) or 'Немає транзакцій'}

КАТЕГОРІЇ ВИТРАТ (ЗА 90 ДНІВ):
{chr(10).join(cat_lines) or 'Немає витрат'}

ТОП МЕРЧАНТИ (ЗА 90 ДНІВ):
{chr(10).join(merch_lines) or 'Немає даних'}

РЕЛЕВАНТНІ ТРАНЗАКЦІЇ ЗА ТЕМОЮ ПИТАННЯ:
{chr(10).join(matched_lines) or 'Специфічних збігів не знайдено'}
"""


def chat_with_finance_ai(
    conn: sqlite3.Connection,
    message: str,
    account_id: str | None = None,
) -> dict[str, Any]:
    """Answer a free-form user question using SQLite financial context and Gemini."""
    clean_msg = message.strip()
    if not clean_msg:
        raise GeminiServiceError("Введіть запитання.", status_code=400)

    api_key, model = _get_gemini_credentials(conn)
    context = _build_chat_context(conn, clean_msg, account_id)

    history_rows = conn.execute(
        "SELECT role, content FROM ai_chat_messages ORDER BY id DESC LIMIT 8"
    ).fetchall()
    history_lines = [
        f"{'Користувач' if r['role'] == 'user' else 'Асистент'}: {r['content']}"
        for r in reversed(history_rows)
    ]
    history_block = "\n".join(history_lines)

    prompt = f"""Ти — персональний фінансовий аналітик. Відповідай природною українською мовою коротко, точно і по суті, спираючись суворо на наведені дані користувача з локальної бази. Якщо даних для точної відповіді недостатньо — прямо скажи про це.

ДАНІ КОРИСТУВАЧА:
{context}

ПОПЕРЕДНІ ПОВІДОМЛЕННЯ:
{history_block or '(новий діалог)'}

ЗАПИТАННЯ КОРИСТУВАЧА:
{clean_msg}
"""

    try:
        client = genai.Client(api_key=api_key)
        response = client.models.generate_content(model=model, contents=prompt)
        reply = (response.text or "").strip()
    except Exception as exc:
        raise GeminiServiceError(
            f"Помилка чату з Gemini ({model}): {_sanitize_gemini_error(exc)}",
            status_code=502,
        ) from exc

    if not reply:
        raise GeminiServiceError("Gemini повернув порожню відповідь.", status_code=502)

    now = int(time.time())
    conn.execute(
        "INSERT INTO ai_chat_messages (role, content, created_at) VALUES (?, ?, ?)",
        ("user", clean_msg, now),
    )
    cur = conn.execute(
        "INSERT INTO ai_chat_messages (role, content, created_at) VALUES (?, ?, ?)",
        ("assistant", reply, now + 1),
    )

    return {
        "id": cur.lastrowid,
        "role": "assistant",
        "content": reply,
        "model": model,
        "created_at": now + 1,
    }
