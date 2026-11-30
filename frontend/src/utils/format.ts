import type { PeriodPreset } from "../types";

export function formatMoney(minor: number, symbol = "₴", showSign = false): string {
  const value = minor / 100;
  const absFormatted = new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Math.abs(value));

  const prefix = minor < 0 ? "-" : showSign && minor > 0 ? "+" : "";
  return symbol ? `${prefix}${absFormatted} ${symbol}` : `${prefix}${absFormatted}`;
}

export function formatMajorMoney(major: number, symbol = "₴"): string {
  const formatted = new Intl.NumberFormat("uk-UA", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  }).format(major);
  return symbol ? `${formatted} ${symbol}` : formatted;
}

export function formatDateTime(ts: number): string {
  const d = new Date(ts * 1000);
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatDateShort(ts: number): string {
  const d = new Date(ts * 1000);
  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(d);
}

export function toDateInputValue(ts: number): string {
  const d = new Date(ts * 1000);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function getPeriodRange(
  preset: PeriodPreset,
  customStart?: string,
  customEnd?: string
): { fromTs: number; toTs: number } {
  const now = new Date();
  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59
  );

  if (preset === "7d") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0);
    return { fromTs: Math.floor(start.getTime() / 1000), toTs: Math.floor(endOfToday.getTime() / 1000) };
  }

  if (preset === "30d") {
    const start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0);
    return { fromTs: Math.floor(start.getTime() / 1000), toTs: Math.floor(endOfToday.getTime() / 1000) };
  }

  if (preset === "current_month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0);
    return { fromTs: Math.floor(start.getTime() / 1000), toTs: Math.floor(endOfToday.getTime() / 1000) };
  }

  if (preset === "prev_month") {
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0);
    const end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59);
    return { fromTs: Math.floor(start.getTime() / 1000), toTs: Math.floor(end.getTime() / 1000) };
  }

  const fallbackStart = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 29, 0, 0, 0);
  const startDate = customStart ? new Date(`${customStart}T00:00:00`) : fallbackStart;
  const endDate = customEnd ? new Date(`${customEnd}T23:59:59`) : endOfToday;
  const fromTs = Number.isNaN(startDate.getTime())
    ? Math.floor(fallbackStart.getTime() / 1000)
    : Math.floor(startDate.getTime() / 1000);
  const toTs = Number.isNaN(endDate.getTime())
    ? Math.floor(endOfToday.getTime() / 1000)
    : Math.floor(endDate.getTime() / 1000);

  return fromTs <= toTs ? { fromTs, toTs } : { fromTs: toTs, toTs: fromTs };
}
