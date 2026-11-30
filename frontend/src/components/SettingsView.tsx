import { useEffect, useState } from "react";
import { Check, Database, KeyRound, Landmark, Trash2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { SettingsResponse } from "../types";
import { formatMoney } from "../utils/format";

interface SettingsViewProps {
  settings: SettingsResponse | null;
  onRefresh: () => Promise<void>;
  onNotify: (type: "success" | "error", text: string) => void;
}

const GEMINI_MODELS = [
  "gemini-4-hydrogen",
  "gemini-2.5-flash",
  "gemini-2.5-pro",
];

export function SettingsView({ settings, onRefresh, onNotify }: SettingsViewProps) {
  const [monoToken, setMonoToken] = useState("");
  const [monoBusy, setMonoBusy] = useState(false);

  const [trackedIds, setTrackedIds] = useState<string[]>([]);
  const [savingAccounts, setSavingAccounts] = useState(false);

  const [geminiKey, setGeminiKey] = useState("");
  const [geminiModel, setGeminiModel] = useState("gemini-4-hydrogen");
  const [geminiBusy, setGeminiBusy] = useState(false);
  const [geminiTestStatus, setGeminiTestStatus] = useState<string | null>(null);

  const [demoBusy, setDemoBusy] = useState(false);

  useEffect(() => {
    if (!settings) return;
    setTrackedIds(settings.accounts.filter((a) => a.is_tracked).map((a) => a.id));
    setGeminiModel(settings.gemini_model || "gemini-4-hydrogen");
  }, [settings]);

  async function handleConnectMonobank(e: React.FormEvent) {
    e.preventDefault();
    setMonoBusy(true);
    try {
      const res = await api.connectMonobank(monoToken.trim() || undefined);
      setMonoToken("");
      await onRefresh();
      onNotify(
        "success",
        `Підключено: ${res.client_name || "Monobank"} (рахунків: ${res.accounts.length})`
      );
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка підключення до Monobank.";
      onNotify("error", msg);
    } finally {
      setMonoBusy(false);
    }
  }

  async function handleToggleAccount(accId: string) {
    const next = trackedIds.includes(accId)
      ? trackedIds.filter((id) => id !== accId)
      : [...trackedIds, accId];
    setTrackedIds(next);
    setSavingAccounts(true);
    try {
      await api.updateTrackedAccounts(next);
      await onRefresh();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Не вдалося оновити список рахунків.";
      onNotify("error", msg);
    } finally {
      setSavingAccounts(false);
    }
  }

  async function handleSaveGemini(e: React.FormEvent) {
    e.preventDefault();
    setGeminiBusy(true);
    try {
      await api.saveGeminiSettings(geminiKey.trim() || undefined, geminiModel);
      setGeminiKey("");
      await onRefresh();
      onNotify("success", `Налаштування Gemini (${geminiModel}) збережено.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка збереження налаштувань Gemini.";
      onNotify("error", msg);
    } finally {
      setGeminiBusy(false);
    }
  }

  async function handleTestGemini() {
    setGeminiBusy(true);
    setGeminiTestStatus(null);
    try {
      const res = await api.testGemini(geminiKey.trim() || undefined, geminiModel);
      setGeminiTestStatus(`Підключено (${res.model}) · ${res.latency_ms} мс`);
      if (geminiKey.trim()) {
        setGeminiKey("");
      }
      await onRefresh();
      onNotify("success", `Ключ Gemini підтверджено (${res.latency_ms} мс).`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка перевірки Gemini API.";
      setGeminiTestStatus(msg);
      onNotify("error", msg);
    } finally {
      setGeminiBusy(false);
    }
  }

  async function handleLoadDemo() {
    setDemoBusy(true);
    try {
      const res = await api.loadDemoData();
      await onRefresh();
      onNotify("success", `Завантажено ${res.accounts} рахунки та ${res.transactions} тестових транзакцій.`);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка завантаження демо-даних.";
      onNotify("error", msg);
    } finally {
      setDemoBusy(false);
    }
  }

  async function handleClearDemo() {
    setDemoBusy(true);
    try {
      await api.clearDemoData();
      await onRefresh();
      onNotify("success", "Демо-дані видалено.");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка видалення демо-даних.";
      onNotify("error", msg);
    } finally {
      setDemoBusy(false);
    }
  }

  const accounts = settings?.accounts ?? [];

  return (
    <div className="space-y-4 max-w-[920px]">
      <div className="pb-4 border-b border-[#26292E]">
        <h1 className="text-[18px] font-semibold tracking-tight text-[#F2F4F7]">Налаштування</h1>
      </div>

      <section className="rounded-[8px] border border-[#26292E] bg-[#141619] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Landmark className="h-4 w-4 text-[#3B82F6]" />
            <h2 className="text-[14px] font-medium text-[#F2F4F7]">Monobank Personal API</h2>
          </div>
          {settings?.has_monobank_token && (
            <span className="inline-flex items-center gap-1 rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2 py-0.5 text-[11px] text-[#22C55E]">
              <Check className="h-3 w-3" />
              <span>{settings.monobank_client_name || "Підключено"}</span>
            </span>
          )}
        </div>

        <form onSubmit={handleConnectMonobank} className="flex flex-wrap items-end gap-2">
          <div className="flex-1 min-w-[240px]">
            <label htmlFor="mono-token" className="block mb-1.5 text-[12px] font-medium text-[#9CA3AF]">
              Персональний токен (X-Token)
            </label>
            <input
              id="mono-token"
              type="password"
              value={monoToken}
              onChange={(e) => setMonoToken(e.target.value)}
              placeholder={
                settings?.has_monobank_token
                  ? `Збережено: ${settings.monobank_token_masked} (введіть новий для заміни)`
                  : "Вставте токен із api.monobank.ua"
              }
              className="h-[34px] w-full rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 text-[13px] text-[#F2F4F7] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={monoBusy || (!monoToken.trim() && !settings?.has_monobank_token)}
            className="h-[34px] whitespace-nowrap rounded-[6px] bg-[#3B82F6] px-3.5 text-[12px] font-medium text-white hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:bg-[#1A1D21] disabled:text-[#6B7280] disabled:border disabled:border-[#26292E] transition-colors duration-150"
          >
            {monoBusy ? "Перевірка..." : "Перевірити і зберегти"}
          </button>
        </form>

        {accounts.length > 0 && (
          <div className="pt-2 border-t border-[#26292E] space-y-2">
            <div className="flex items-center justify-between text-[12px] text-[#9CA3AF]">
              <span>Відстежувані рахунки та картки</span>
              {savingAccounts && <span className="text-[#6B7280]">Збереження...</span>}
            </div>
            <div className="divide-y divide-[#26292E] rounded-[6px] border border-[#26292E] bg-[#0B0C0E]">
              {accounts.map((acc) => {
                const checked = trackedIds.includes(acc.id);
                const sym =
                  acc.currency_code === 840 ? "$" : acc.currency_code === 978 ? "€" : "₴";
                return (
                  <label
                    key={acc.id}
                    className="flex items-center justify-between gap-3 px-3 py-2.5 cursor-pointer hover:bg-[#141619] transition-colors duration-100"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => void handleToggleAccount(acc.id)}
                        className="h-4 w-4 rounded-[4px] border-[#343840] bg-[#141619] accent-[#3B82F6]"
                      />
                      <span className="truncate text-[13px] text-[#F2F4F7]">{acc.name}</span>
                      {acc.is_demo && (
                        <span className="rounded-[4px] border border-[#26292E] bg-[#141619] px-1.5 py-0.5 text-[10px] text-[#9CA3AF]">
                          ДЕМО
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[13px] font-medium text-[#F2F4F7] tabular-nums">
                      {formatMoney(acc.balance, sym)}
                    </span>
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </section>

      <section className="rounded-[8px] border border-[#26292E] bg-[#141619] p-4 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#3B82F6]" />
            <h2 className="text-[14px] font-medium text-[#F2F4F7]">Gemini AI</h2>
          </div>
          {settings?.has_gemini_api_key && (
            <span className="text-[12px] text-[#9CA3AF] tabular-nums">
              Ключ: {settings.gemini_api_key_masked}
            </span>
          )}
        </div>

        <form onSubmit={handleSaveGemini} className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
          <div className="sm:col-span-6">
            <label htmlFor="gemini-key" className="block mb-1.5 text-[12px] font-medium text-[#9CA3AF]">
              Gemini API Key (Google AI Studio)
            </label>
            <input
              id="gemini-key"
              type="password"
              value={geminiKey}
              onChange={(e) => setGeminiKey(e.target.value)}
              placeholder={
                settings?.has_gemini_api_key
                  ? `Збережено: ${settings.gemini_api_key_masked}`
                  : "AIza..."
              }
              className="h-[34px] w-full rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 text-[13px] text-[#F2F4F7] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
          </div>

          <div className="sm:col-span-3">
            <label htmlFor="gemini-model" className="block mb-1.5 text-[12px] font-medium text-[#9CA3AF]">
              Модель
            </label>
            <select
              id="gemini-model"
              value={geminiModel}
              onChange={(e) => setGeminiModel(e.target.value)}
              className="h-[34px] w-full rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2.5 text-[13px] text-[#F2F4F7] focus:border-[#3B82F6] focus:outline-none"
            >
              {GEMINI_MODELS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-3 flex items-center gap-2">
            <button
              type="submit"
              disabled={geminiBusy}
              className="h-[34px] flex-1 whitespace-nowrap rounded-[6px] bg-[#3B82F6] px-3 text-[12px] font-medium text-white hover:bg-[#2563EB] disabled:opacity-50 transition-colors duration-150"
            >
              Зберегти
            </button>
            <button
              type="button"
              disabled={geminiBusy || (!geminiKey.trim() && !settings?.has_gemini_api_key)}
              onClick={() => void handleTestGemini()}
              className="h-[34px] whitespace-nowrap rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 text-[12px] font-medium text-[#F2F4F7] hover:bg-[#1A1D21] disabled:cursor-not-allowed disabled:opacity-50 transition-colors duration-150"
            >
              Тест
            </button>
          </div>
        </form>

        {geminiTestStatus && (
          <div className="text-[12px] text-[#9CA3AF] tabular-nums">{geminiTestStatus}</div>
        )}
      </section>

      <section className="rounded-[8px] border border-[#26292E] bg-[#141619] p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Database className="h-4 w-4 text-[#3B82F6]" />
            <h2 className="text-[14px] font-medium text-[#F2F4F7]">Тестові дані</h2>
          </div>
          <p className="text-[12px] text-[#9CA3AF]">
            Завантажує 3 демо-рахунки (UAH/USD) та ~120 транзакцій за останні 60 днів.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={demoBusy}
            onClick={() => void handleLoadDemo()}
            className="h-[34px] whitespace-nowrap rounded-[6px] border border-[#26292E] bg-[#1A1D21] px-3.5 text-[12px] font-medium text-[#F2F4F7] hover:border-[#343840] disabled:opacity-50 transition-colors duration-150"
          >
            {demoBusy ? "Завантаження..." : "Завантажити тестові транзакції"}
          </button>

          {settings?.has_demo_data && (
            <button
              type="button"
              disabled={demoBusy}
              onClick={() => void handleClearDemo()}
              className="inline-flex h-[34px] whitespace-nowrap items-center gap-1.5 rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 text-[12px] font-medium text-[#EF4444] hover:bg-[#1A1D21] disabled:opacity-50 transition-colors duration-150"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Видалити демо</span>
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
