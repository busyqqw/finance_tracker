import { ArrowDown, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import type { Transaction } from "../types";
import { formatDateTime, formatMoney } from "../utils/format";

interface TransactionsTableProps {
  items: Transaction[];
  total: number;
  loading: boolean;
  categories: string[];
  search: string;
  onSearchChange: (val: string) => void;
  categoryFilter: string;
  onCategoryFilterChange: (val: string) => void;
  txType: string;
  onTxTypeChange: (val: string) => void;
  sortBy: "time" | "amount";
  sortDir: "asc" | "desc";
  onToggleSort: (col: "time" | "amount") => void;
  page: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onUpdateCategory: (txId: string, category: string) => void;
  hasAnyAccounts: boolean;
  onLoadDemo: () => void;
  onGoSettings: () => void;
}

export function TransactionsTable({
  items,
  total,
  loading,
  categories,
  search,
  onSearchChange,
  categoryFilter,
  onCategoryFilterChange,
  txType,
  onTxTypeChange,
  sortBy,
  sortDir,
  onToggleSort,
  page,
  pageSize,
  onPageChange,
  onUpdateCategory,
  hasAnyAccounts,
  onLoadDemo,
  onGoSettings,
}: TransactionsTableProps) {
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const startItem = total === 0 ? 0 : page * pageSize + 1;
  const endItem = Math.min(total, (page + 1) * pageSize);

  const renderSortIcon = (col: "time" | "amount") => {
    if (sortBy !== col) return <ArrowUpDown className="h-3.5 w-3.5 text-[#6B7280]" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-[#3B82F6]" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-[#3B82F6]" />
    );
  };

  return (
    <div className="rounded-[8px] border border-[#26292E] bg-[#141619]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#26292E] px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-[14px] font-medium text-[#F2F4F7]">Транзакції</h2>
          <span className="text-[12px] text-[#6B7280] tabular-nums">({total})</span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#6B7280]" />
            <input
              type="text"
              value={search}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder="Пошук за описом..."
              aria-label="Пошук за описом"
              className="h-[32px] w-[200px] sm:w-[230px] rounded-[6px] border border-[#26292E] bg-[#0B0C0E] pl-8 pr-2.5 text-[12px] text-[#F2F4F7] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <select
            value={categoryFilter}
            onChange={(e) => onCategoryFilterChange(e.target.value)}
            aria-label="Фільтр за категорією"
            className="h-[32px] rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2.5 text-[12px] text-[#F2F4F7] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value="all">Усі категорії</option>
            {categories.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <select
            value={txType}
            onChange={(e) => onTxTypeChange(e.target.value)}
            aria-label="Фільтр за типом операції"
            className="h-[32px] rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2.5 text-[12px] text-[#F2F4F7] focus:border-[#3B82F6] focus:outline-none"
          >
            <option value="all">Усі операції</option>
            <option value="expense">Лише витрати</option>
            <option value="income">Лише доходи</option>
          </select>
        </div>
      </div>

      {!loading && items.length === 0 ? (
        <div className="px-4 py-12 text-center">
          <p className="text-[13px] text-[#9CA3AF]">
            {hasAnyAccounts
              ? "Транзакцій за обраними фільтрами не знайдено."
              : "Локальна база поки порожня. Підключіть Monobank API або завантажте тестові дані."}
          </p>
          {!hasAnyAccounts && (
            <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={onLoadDemo}
                className="rounded-[6px] bg-[#3B82F6] px-3.5 py-2 text-[12px] font-medium text-white hover:bg-[#2563EB] transition-colors duration-150"
              >
                Завантажити тестові транзакції
              </button>
              <button
                type="button"
                onClick={onGoSettings}
                className="rounded-[6px] border border-[#26292E] bg-[#1A1D21] px-3.5 py-2 text-[12px] font-medium text-[#F2F4F7] hover:border-[#343840] transition-colors duration-150"
              >
                Налаштувати Monobank API
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[13px]">
            <thead>
              <tr className="border-b border-[#26292E] text-[12px] font-medium text-[#9CA3AF]">
                <th className="whitespace-nowrap px-4 py-2.5">
                  <button
                    type="button"
                    onClick={() => onToggleSort("time")}
                    className="inline-flex items-center gap-1 hover:text-[#F2F4F7] transition-colors duration-150"
                  >
                    <span>Дата</span>
                    {renderSortIcon("time")}
                  </button>
                </th>
                <th className="px-4 py-2.5">Опис</th>
                <th className="whitespace-nowrap px-4 py-2.5">Категорія</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-right">MCC</th>
                <th className="whitespace-nowrap px-4 py-2.5 text-right">
                  <button
                    type="button"
                    onClick={() => onToggleSort("amount")}
                    className="inline-flex items-center gap-1 hover:text-[#F2F4F7] transition-colors duration-150"
                  >
                    <span>Сума</span>
                    {renderSortIcon("amount")}
                  </button>
                </th>
                <th className="whitespace-nowrap px-4 py-2.5 text-right">Залишок</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#26292E]">
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-[13px] text-[#6B7280]">
                    Завантаження транзакцій...
                  </td>
                </tr>
              ) : (
                items.map((tx) => {
                  const isIncome = tx.amount > 0;
                  return (
                    <tr
                      key={tx.id}
                      className="hover:bg-[#1A1D21]/60 transition-colors duration-100"
                    >
                      <td className="whitespace-nowrap px-4 py-2.5 text-[12px] text-[#9CA3AF] tabular-nums">
                        {formatDateTime(tx.time)}
                      </td>
                      <td className="px-4 py-2.5 max-w-[280px]">
                        <div className="truncate font-medium text-[#F2F4F7]">
                          {tx.description}
                        </div>
                        <div className="truncate text-[11px] text-[#6B7280]">
                          {tx.account_name}
                          {tx.hold ? " · В обробці" : ""}
                          {tx.comment ? ` · ${tx.comment}` : ""}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        <select
                          value={tx.category}
                          onChange={(e) => onUpdateCategory(tx.id, e.target.value)}
                          aria-label={`Категорія для ${tx.description}`}
                          className={`h-[28px] rounded-[6px] border px-2 text-[12px] focus:border-[#3B82F6] focus:outline-none ${
                            tx.manual_category
                              ? "border-[#3B82F6]/50 bg-[#0B0C0E] text-[#F2F4F7]"
                              : "border-[#26292E] bg-[#0B0C0E] text-[#D1D5DB]"
                          }`}
                        >
                          {categories.map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-[12px] text-[#6B7280] tabular-nums">
                        {tx.mcc || "—"}
                      </td>
                      <td
                        className={`whitespace-nowrap px-4 py-2.5 text-right font-medium tabular-nums ${
                          isIncome ? "text-[#22C55E]" : "text-[#EF4444]"
                        }`}
                      >
                        {formatMoney(tx.amount, tx.currency_symbol, true)}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-right text-[12px] text-[#9CA3AF] tabular-nums">
                        {formatMoney(tx.balance, tx.currency_symbol)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      {total > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#26292E] px-4 py-2.5 text-[12px] text-[#9CA3AF]">
          <span className="tabular-nums">
            Показано {startItem}–{endItem} із {total}
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              disabled={page === 0}
              onClick={() => onPageChange(page - 1)}
              className="inline-flex h-[28px] items-center gap-1 rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2.5 text-[#F2F4F7] hover:bg-[#1A1D21] disabled:cursor-not-allowed disabled:opacity-40 transition-colors duration-150"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              <span>Назад</span>
            </button>
            <span className="px-2 tabular-nums text-[#6B7280]">
              {page + 1} / {totalPages}
            </span>
            <button
              type="button"
              disabled={page + 1 >= totalPages}
              onClick={() => onPageChange(page + 1)}
              className="inline-flex h-[28px] items-center gap-1 rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2.5 text-[#F2F4F7] hover:bg-[#1A1D21] disabled:cursor-not-allowed disabled:opacity-40 transition-colors duration-150"
            >
              <span>Далі</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
