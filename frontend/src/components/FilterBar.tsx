import { RefreshCw } from "lucide-react";
import type { Account, PeriodPreset } from "../types";

interface FilterBarProps {
  title: string;
  preset: PeriodPreset;
  onPresetChange: (preset: PeriodPreset) => void;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (val: string) => void;
  onCustomEndChange: (val: string) => void;
  accounts: Account[];
  selectedAccountId: string;
  onAccountChange: (accountId: string) => void;
  showSync?: boolean;
  canSync?: boolean;
  cooldownSec?: number;
  isSyncing?: boolean;
  onSync?: () => void;
  showStatsOptions?: boolean;
  excludeTransfers?: boolean;
  onExcludeTransfersChange?: (val: boolean) => void;
  netRefunds?: boolean;
  onNetRefundsChange?: (val: boolean) => void;
}

const PERIOD_OPTIONS: { id: PeriodPreset; label: string }[] = [
  { id: "7d", label: "7 днів" },
  { id: "30d", label: "30 днів" },
  { id: "current_month", label: "Пот. місяць" },
  { id: "prev_month", label: "Мин. місяць" },
  { id: "custom", label: "Період" },
];

export function FilterBar({
  title,
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  accounts,
  selectedAccountId,
  onAccountChange,
  showSync = false,
  canSync = false,
  cooldownSec = 0,
  isSyncing = false,
  onSync,
  showStatsOptions = false,
  excludeTransfers = false,
  onExcludeTransfersChange,
  netRefunds = false,
  onNetRefundsChange,
}: FilterBarProps) {
  return (
    <div className="flex flex-col gap-3 pb-4 border-b border-[#26292E]">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[18px] font-semibold tracking-tight text-[#F2F4F7]">{title}</h1>

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex flex-wrap items-center rounded-[6px] border border-[#26292E] bg-[#141619] p-0.5"
            role="group"
            aria-label="Вибір періоду"
          >
            {PERIOD_OPTIONS.map((opt) => {
              const active = preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onPresetChange(opt.id)}
                  className={`rounded-[5px] px-2.5 py-1 text-[12px] font-medium whitespace-nowrap transition-colors duration-150 ${
                    active
                      ? "bg-[#1A1D21] text-[#F2F4F7] border border-[#343840]"
                      : "text-[#9CA3AF] border border-transparent hover:text-[#F2F4F7]"
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          <select
            value={selectedAccountId}
            onChange={(e) => onAccountChange(e.target.value)}
            aria-label="Вибір рахунку"
            className="h-[32px] rounded-[6px] border border-[#26292E] bg-[#141619] px-2.5 text-[12px] text-[#F2F4F7] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value="all">Усі відстежувані рахунки</option>
            {accounts.map((acc) => (
              <option key={acc.id} value={acc.id}>
                {acc.name}
              </option>
            ))}
          </select>

          {showSync && onSync && (
            <button
              type="button"
              disabled={!canSync || cooldownSec > 0 || isSyncing}
              onClick={onSync}
              className="inline-flex h-[32px] min-w-[152px] items-center justify-center gap-1.5 whitespace-nowrap rounded-[6px] bg-[#3B82F6] px-3 text-[12px] font-medium text-white hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:bg-[#1A1D21] disabled:text-[#6B7280] disabled:border disabled:border-[#26292E] transition-colors duration-150"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing ? "animate-spin" : ""}`} />
              <span className="tabular-nums">
                {isSyncing
                  ? "Синхронізація..."
                  : cooldownSec > 0
                    ? `Синхр. (${cooldownSec} с)`
                    : "Синхронізувати"}
              </span>
            </button>
          )}
        </div>
      </div>

      {(preset === "custom" || showStatsOptions) && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[12px]">
          {preset === "custom" ? (
            <div className="flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-2 text-[#9CA3AF]">
                <span>З</span>
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => onCustomStartChange(e.target.value)}
                  className="h-[30px] rounded-[6px] border border-[#26292E] bg-[#141619] px-2 text-[12px] text-[#F2F4F7] tabular-nums focus:border-[#3B82F6] focus:outline-none"
                />
              </label>
              <label className="flex items-center gap-2 text-[#9CA3AF]">
                <span>По</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => onCustomEndChange(e.target.value)}
                  className="h-[30px] rounded-[6px] border border-[#26292E] bg-[#141619] px-2 text-[12px] text-[#F2F4F7] tabular-nums focus:border-[#3B82F6] focus:outline-none"
                />
              </label>
            </div>
          ) : (
            <div />
          )}

          {showStatsOptions && onExcludeTransfersChange && onNetRefundsChange && (
            <div className="flex flex-wrap items-center gap-4 text-[#9CA3AF]">
              <label className="inline-flex items-center gap-2 cursor-pointer select-none hover:text-[#F2F4F7]">
                <input
                  type="checkbox"
                  checked={excludeTransfers}
                  onChange={(e) => onExcludeTransfersChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded-[4px] border-[#343840] bg-[#141619] accent-[#3B82F6]"
                />
                <span>Без переказів (P2P / Банки)</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer select-none hover:text-[#F2F4F7]">
                <input
                  type="checkbox"
                  checked={netRefunds}
                  onChange={(e) => onNetRefundsChange(e.target.checked)}
                  className="h-3.5 w-3.5 rounded-[4px] border-[#343840] bg-[#141619] accent-[#3B82F6]"
                />
                <span>Зарахувати повернення у витрати</span>
              </label>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
