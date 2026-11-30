import type { AnalyticsResponse } from "../types";
import { formatMoney } from "../utils/format";

interface MetricStripProps {
  analytics: AnalyticsResponse | null;
  loading: boolean;
}

export function MetricStrip({ analytics, loading }: MetricStripProps) {
  const sym = analytics?.currency_symbol ?? "₴";

  const extraText =
    analytics && analytics.extra_balances.length > 0
      ? analytics.extra_balances
          .map((b) => formatMoney(b.balance, b.currency_symbol))
          .join(" · ")
      : null;

  return (
    <div className="grid grid-cols-2 lg:grid-cols-4 rounded-[8px] border border-[#26292E] bg-[#141619] divide-y lg:divide-y-0 lg:divide-x divide-[#26292E]">
      <div className="px-4 py-3">
        <div className="text-[12px] text-[#9CA3AF]">Загальний баланс</div>
        <div className="mt-1 text-[20px] font-semibold tracking-tight text-[#F2F4F7] tabular-nums">
          {loading ? "—" : formatMoney(analytics?.total_balance ?? 0, sym)}
        </div>
        {extraText && !loading && (
          <div className="mt-0.5 text-[11px] text-[#6B7280] tabular-nums">
            + {extraText}
          </div>
        )}
      </div>

      <div className="px-4 py-3 border-l border-[#26292E] lg:border-l-0">
        <div className="text-[12px] text-[#9CA3AF]">Витрати за період</div>
        <div className="mt-1 text-[20px] font-semibold tracking-tight text-[#EF4444] tabular-nums">
          {loading
            ? "—"
            : analytics?.total_expense
              ? `-${formatMoney(analytics.total_expense, sym)}`
              : formatMoney(0, sym)}
        </div>
      </div>

      <div className="px-4 py-3">
        <div className="text-[12px] text-[#9CA3AF]">Доходи за період</div>
        <div className="mt-1 text-[20px] font-semibold tracking-tight text-[#22C55E] tabular-nums">
          {loading
            ? "—"
            : analytics?.total_income
              ? `+${formatMoney(analytics.total_income, sym)}`
              : formatMoney(0, sym)}
        </div>
      </div>

      <div className="px-4 py-3 border-l border-[#26292E] lg:border-l-0">
        <div className="text-[12px] text-[#9CA3AF]">Середні витрати / день</div>
        <div className="mt-1 text-[20px] font-semibold tracking-tight text-[#F2F4F7] tabular-nums">
          {loading ? "—" : formatMoney(analytics?.avg_daily_expense ?? 0, sym)}
        </div>
      </div>
    </div>
  );
}
