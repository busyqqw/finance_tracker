"""Application configuration and constants."""

from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "finance.db"
FRONTEND_DIST_DIR = BASE_DIR / "frontend" / "dist"

MONOBANK_API_BASE = "https://api.monobank.ua"
MONOBANK_COOLDOWN_SECONDS = 60
# Monobank statement endpoint allows max 31 days + 1 hour per call
MONOBANK_MAX_RANGE_SECONDS = 31 * 86400

DEFAULT_GEMINI_MODEL = "gemini-4-hydrogen"

CURRENCY_INFO: dict[int, tuple[str, str]] = {
    980: ("UAH", "₴"),
    840: ("USD", "$"),
    978: ("EUR", "€"),
    985: ("PLN", "zł"),
    826: ("GBP", "£"),
    756: ("CHF", "CHF"),
    203: ("CZK", "Kč"),
}

CATEGORIES = [
    "Продукти",
    "Кафе та ресторани",
    "Транспорт",
    "Підписки",
    "Комуналка",
    "Перекази",
    "Розваги",
    "Здоров'я",
    "Інше",
]

LEGACY_CATEGORY_MAP: dict[str, str] = {
    "Продукты": "Продукти",
    "Кафе/Рестораны": "Кафе та ресторани",
    "Транспорт": "Транспорт",
    "Подписки": "Підписки",
    "Коммуналка": "Комуналка",
    "Переводы": "Перекази",
    "Развлечения": "Розваги",
    "Здоровье": "Здоров'я",
    "Другое": "Інше",
}
