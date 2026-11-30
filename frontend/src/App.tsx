import { useCallback, useEffect, useMemo, useState } from "react";
import { Menu, X } from "lucide-react";
import { api, ApiError } from "./api/client";
import { AiPanel } from "./components/AiPanel";
import { CategoryChart } from "./components/CategoryChart";
import { DailySpendChart } from "./components/DailySpendChart";
import { FilterBar } from "./components/FilterBar";
import { MetricStrip } from "./components/MetricStrip";
import { SettingsView } from "./components/SettingsView";
import { Sidebar } from "./components/Sidebar";
import { TransactionsTable } from "./components/TransactionsTable";
import type {
  AnalyticsResponse,
  NavTab,
  PeriodPreset,
  SettingsResponse,
  Transaction,
} from "./types";
import { getPeriodRange, toDateInputValue } from "./utils/format";

const PAGE_SIZE = 25;

export function App() {
  const [activeTab, setActiveTab] = useState<NavTab>("dashboard");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [settings, setSettings] = useState<SettingsResponse | null>(null);
  const [cooldownSec, setCooldownSec] = useState(0);
  const [isSyncing, setIsSyncing] = useState(false);

  const nowSec = Math.floor(Date.now() / 1000);
  const [preset, setPreset] = useState<PeriodPreset>("30d");
  const [customStart, setCustomStart] = useState(() => toDateInputValue(nowSec - 29 * 86400));
  const [customEnd, setCustomEnd] = useState(() => toDateInputValue(nowSec));
  const [selectedAccountId, setSelectedAccountId] = useState("all");
  const [excludeTransfers, setExcludeTransfers] = useState(false);
  const [netRefunds, setNetRefunds] = useState(false);

  const [analytics, setAnalytics] = useState<AnalyticsResponse | null>(null);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);

  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [txTotal, setTxTotal] = useState(0);
  const [txLoading, setTxLoading] = useState(true);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [txType, setTxType] = useState("all");
  const [sortBy, setSortBy] = useState<"time" | "amount">("time");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [page, setPage] = useState(0);

  const [notice, setNotice] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const notify = useCallback((type: "success" | "error", text: string) => {
    setNotice({ type, text });
  }, []);

  useEffect(() => {
    if (!notice) return;
    const id = window.setTimeout(() => setNotice(null), 4500);
    return () => window.clearTimeout(id);
  }, [notice]);

  useEffect(() => {
    if (cooldownSec <= 0) return;
    const id = window.setInterval(() => {
      setCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [cooldownSec]);

  const { fromTs, toTs } = useMemo(
    () => getPeriodRange(preset, customStart, customEnd),
    [preset, customStart, customEnd]
  );

  const refreshSettings = useCallback(async () => {
    const data = await api.getSettings();
    setSettings(data);
    setCooldownSec(data.sync_cooldown_remaining);
  }, []);

  const refreshDashboard = useCallback(async () => {
    setAnalyticsLoading(true);
    setTxLoading(true);
    try {
      const [analyticsRes, txRes] = await Promise.all([
        api.getAnalytics(fromTs, toTs, selectedAccountId, excludeTransfers, netRefunds),
        api.getTransactions({
          from_ts: fromTs,
          to_ts: toTs,
          account_id: selectedAccountId,
          category: categoryFilter,
          tx_type: txType,
          search,
          sort_by: sortBy,
          sort_dir: sortDir,
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        }),
      ]);
      setAnalytics(analyticsRes);
      setTransactions(txRes.items);
      setTxTotal(txRes.total);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Не вдалося завантажити дані.";
      notify("error", msg);
    } finally {
      setAnalyticsLoading(false);
      setTxLoading(false);
    }
  }, [
    fromTs,
    toTs,
    selectedAccountId,
    excludeTransfers,
    netRefunds,
    categoryFilter,
    txType,
    search,
    sortBy,
    sortDir,
    page,
    notify,
  ]);

  useEffect(() => {
    void refreshSettings();
  }, [refreshSettings]);

  useEffect(() => {
    if (activeTab === "dashboard") {
      void refreshDashboard();
    }
  }, [activeTab, refreshDashboard]);

  const trackedAccounts = useMemo(
    () => (settings?.accounts ?? []).filter((a) => a.is_tracked),
    [settings]
  );

  useEffect(() => {
    if (
      selectedAccountId !== "all" &&
      trackedAccounts.length > 0 &&
      !trackedAccounts.some((a) => a.id === selectedAccountId)
    ) {
      setSelectedAccountId("all");
    }
  }, [selectedAccountId, trackedAccounts]);

  const realTrackedAccounts = useMemo(
    () => trackedAccounts.filter((a) => !a.is_demo),
    [trackedAccounts]
  );

  const canSyncRealAccount =
    Boolean(settings?.has_monobank_token) &&
    realTrackedAccounts.length > 0 &&
    (selectedAccountId === "all" ||
      realTrackedAccounts.some((a) => a.id === selectedAccountId));

  async function handleSync() {
    if (!settings?.has_monobank_token) {
      notify("error", "Вкажіть токен Monobank у налаштуваннях.");
      return;
    }
    const target =
      selectedAccountId !== "all"
        ? realTrackedAccounts.find((a) => a.id === selectedAccountId)
        : realTrackedAccounts[0];

    if (!target) {
      notify("error", "Немає обраного реального рахунку Monobank для синхронізації.");
      return;
    }

    setIsSyncing(true);
    try {
      const res = await api.syncStatement(target.id, fromTs, toTs);
      setCooldownSec(res.cooldown_remaining_sec);
      await refreshSettings();
      await refreshDashboard();
      notify(
        "success",
        `${res.account_name}: завантажено ${res.fetched} (нових: ${res.inserted}).`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 429) {
        setCooldownSec(err.retryAfter ?? 60);
      }
      const msg = err instanceof ApiError ? err.message : "Помилка синхронізації з Monobank.";
      notify("error", msg);
    } finally {
      setIsSyncing(false);
    }
  }

  async function handleUpdateCategory(txId: string, category: string) {
    try {
      await api.updateTransactionCategory(txId, category);
      setTransactions((prev) =>
        prev.map((tx) =>
          tx.id === txId ? { ...tx, category, manual_category: category } : tx
        )
      );
      const updatedAnalytics = await api.getAnalytics(
        fromTs,
        toTs,
        selectedAccountId,
        excludeTransfers,
        netRefunds
      );
      setAnalytics(updatedAnalytics);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Не вдалося оновити категорію.";
      notify("error", msg);
    }
  }

  async function handleQuickLoadDemo() {
    try {
      const res = await api.loadDemoData();
      await refreshSettings();
      await refreshDashboard();
      notify("success", `Завантажено ${res.accounts} рахунки та ${res.transactions} тестових транзакцій.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка завантаження тестових даних.";
      notify("error", msg);
    }
  }

  function handleToggleSort(col: "time" | "amount") {
    setPage(0);
    if (sortBy === col) {
      setSortDir((prev) => (prev === "desc" ? "asc" : "desc"));
    } else {
      setSortBy(col);
      setSortDir("desc");
    }
  }

  return (
    <div className="flex min-h-screen bg-[#0B0C0E] text-[#F2F4F7]">
      <Sidebar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        trackedCount={trackedAccounts.length}
        cooldownSec={cooldownSec}
        lastSyncAt={settings?.last_sync_at ?? null}
        hasMonobankToken={Boolean(settings?.has_monobank_token) && realTrackedAccounts.length > 0}
        isSyncing={isSyncing}
        onQuickSync={() => void handleSync()}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-12 items-center justify-between border-b border-[#26292E] bg-[#0F1013] px-4 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="inline-flex items-center gap-2 rounded-[6px] px-2 py-1 text-[13px] font-medium text-[#F2F4F7] hover:bg-[#1A1D21]"
          >
            <Menu className="h-4 w-4" />
            <span>Фінансовий трекер</span>
          </button>
          <span className="text-[12px] text-[#9CA3AF]">
            {activeTab === "dashboard"
              ? "Дашборд"
              : activeTab === "ai"
                ? "AI-Аналіз"
                : "Налаштування"}
          </span>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-[1440px] w-full mx-auto">
          {activeTab === "dashboard" && (
            <div className="space-y-4">
              <FilterBar
                title="Дашборд"
                preset={preset}
                onPresetChange={(p) => {
                  setPreset(p);
                  setPage(0);
                }}
                customStart={customStart}
                customEnd={customEnd}
                onCustomStartChange={(v) => {
                  setCustomStart(v);
                  setPage(0);
                }}
                onCustomEndChange={(v) => {
                  setCustomEnd(v);
                  setPage(0);
                }}
                accounts={trackedAccounts}
                selectedAccountId={selectedAccountId}
                onAccountChange={(id) => {
                  setSelectedAccountId(id);
                  setPage(0);
                }}
                showSync
                canSync={canSyncRealAccount}
                cooldownSec={cooldownSec}
                isSyncing={isSyncing}
                onSync={() => void handleSync()}
                showStatsOptions
                excludeTransfers={excludeTransfers}
                onExcludeTransfersChange={setExcludeTransfers}
                netRefunds={netRefunds}
                onNetRefundsChange={setNetRefunds}
              />

              <MetricStrip analytics={analytics} loading={analyticsLoading} />

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-7">
                  <DailySpendChart
                    data={analytics?.daily_series ?? []}
                    currencySymbol={analytics?.currency_symbol ?? "₴"}
                  />
                </div>
                <div className="lg:col-span-5">
                  <CategoryChart
                    data={analytics?.by_category ?? []}
                    currencySymbol={analytics?.currency_symbol ?? "₴"}
                  />
                </div>
              </div>

              <TransactionsTable
                items={transactions}
                total={txTotal}
                loading={txLoading}
                categories={settings?.categories ?? []}
                search={search}
                onSearchChange={(v) => {
                  setSearch(v);
                  setPage(0);
                }}
                categoryFilter={categoryFilter}
                onCategoryFilterChange={(v) => {
                  setCategoryFilter(v);
                  setPage(0);
                }}
                txType={txType}
                onTxTypeChange={(v) => {
                  setTxType(v);
                  setPage(0);
                }}
                sortBy={sortBy}
                sortDir={sortDir}
                onToggleSort={handleToggleSort}
                page={page}
                pageSize={PAGE_SIZE}
                onPageChange={setPage}
                onUpdateCategory={(id, cat) => void handleUpdateCategory(id, cat)}
                hasAnyAccounts={(settings?.accounts.length ?? 0) > 0}
                onLoadDemo={() => void handleQuickLoadDemo()}
                onGoSettings={() => setActiveTab("settings")}
              />
            </div>
          )}

          {activeTab === "ai" && (
            <AiPanel
              preset={preset}
              onPresetChange={setPreset}
              customStart={customStart}
              customEnd={customEnd}
              onCustomStartChange={setCustomStart}
              onCustomEndChange={setCustomEnd}
              fromTs={fromTs}
              toTs={toTs}
              accounts={trackedAccounts}
              selectedAccountId={selectedAccountId}
              onAccountChange={setSelectedAccountId}
              hasGeminiKey={Boolean(settings?.has_gemini_api_key)}
              geminiModel={settings?.gemini_model ?? "gemini-4-hydrogen"}
              onGoSettings={() => setActiveTab("settings")}
              onNotify={notify}
            />
          )}

          {activeTab === "settings" && (
            <SettingsView
              settings={settings}
              onRefresh={async () => {
                await refreshSettings();
                await refreshDashboard();
              }}
              onNotify={notify}
            />
          )}
        </main>
      </div>

      {notice && (
        <div
          role="status"
          className={`fixed bottom-4 right-4 z-50 flex items-center gap-3 rounded-[6px] border px-3.5 py-2.5 text-[12px] shadow-md ${
            notice.type === "error"
              ? "border-[#EF4444]/40 bg-[#1A1D21] text-[#F2F4F7]"
              : "border-[#22C55E]/40 bg-[#1A1D21] text-[#F2F4F7]"
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full ${
              notice.type === "error" ? "bg-[#EF4444]" : "bg-[#22C55E]"
            }`}
          />
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[#6B7280] hover:text-[#F2F4F7]"
            aria-label="Закрити сповіщення"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
    </div>
  );
}

export default App;
