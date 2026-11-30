import { useEffect, useState } from "react";
import { Send, Sparkles, Trash2 } from "lucide-react";
import { api, ApiError } from "../api/client";
import type { Account, AiAnalysis, AiChatMessage, PeriodPreset } from "../types";
import { formatDateShort } from "../utils/format";
import { FilterBar } from "./FilterBar";
import { SimpleMarkdown } from "./SimpleMarkdown";

interface AiPanelProps {
  preset: PeriodPreset;
  onPresetChange: (preset: PeriodPreset) => void;
  customStart: string;
  customEnd: string;
  onCustomStartChange: (val: string) => void;
  onCustomEndChange: (val: string) => void;
  fromTs: number;
  toTs: number;
  accounts: Account[];
  selectedAccountId: string;
  onAccountChange: (accountId: string) => void;
  hasGeminiKey: boolean;
  geminiModel: string;
  onGoSettings: () => void;
  onNotify: (type: "success" | "error", text: string) => void;
}

const EXAMPLE_PROMPTS = [
  "Скільки я витратив на каву та доставку за останні 2 місяці?",
  "Які регулярні підписки в мене активні і скільки вони коштують за рік?",
  "На чому найпростіше заощадити 15% витрат?",
];

export function AiPanel({
  preset,
  onPresetChange,
  customStart,
  customEnd,
  onCustomStartChange,
  onCustomEndChange,
  fromTs,
  toTs,
  accounts,
  selectedAccountId,
  onAccountChange,
  hasGeminiKey,
  geminiModel,
  onGoSettings,
  onNotify,
}: AiPanelProps) {
  const [analyses, setAnalyses] = useState<AiAnalysis[]>([]);
  const [selectedAnalysis, setSelectedAnalysis] = useState<AiAnalysis | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [chatInput, setChatInput] = useState("");
  const [sendingChat, setSendingChat] = useState(false);

  useEffect(() => {
    void loadInitial();
  }, []);

  async function loadInitial() {
    try {
      const [analysesRes, chatRes] = await Promise.all([
        api.getAiAnalyses(),
        api.getChatHistory(),
      ]);
      setAnalyses(analysesRes.items);
      if (analysesRes.items.length > 0) {
        setSelectedAnalysis(analysesRes.items[0]);
      }
      setMessages(chatRes.items);
    } catch {
      // ignore initial load errors
    }
  }

  async function handleRunAnalysis() {
    if (!hasGeminiKey) {
      onNotify("error", "Вкажіть ключ Gemini API у налаштуваннях.");
      return;
    }
    setAnalyzing(true);
    try {
      const res = await api.runAiAnalysis(fromTs, toTs, selectedAccountId);
      setSelectedAnalysis(res);
      setAnalyses((prev) => [res, ...prev.slice(0, 9)]);
      onNotify("success", "Розбір за період сформовано.");
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Не вдалося виконати AI-розбір.";
      onNotify("error", msg);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleSendChat(textOverride?: string) {
    const query = (textOverride ?? chatInput).trim();
    if (!query || sendingChat) return;
    if (!hasGeminiKey) {
      onNotify("error", "Вкажіть ключ Gemini API у налаштуваннях.");
      return;
    }

    const tempUserMsg: AiChatMessage = {
      id: Date.now(),
      role: "user",
      content: query,
      created_at: Math.floor(Date.now() / 1000),
    };
    setMessages((prev) => [...prev, tempUserMsg]);
    if (!textOverride) setChatInput("");
    setSendingChat(true);

    try {
      const reply = await api.sendChatMessage(query, selectedAccountId);
      setMessages((prev) => [
        ...prev,
        {
          id: reply.id,
          role: "assistant",
          content: reply.content,
          created_at: reply.created_at,
        },
      ]);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : "Помилка чату з Gemini.";
      onNotify("error", msg);
    } finally {
      setSendingChat(false);
    }
  }

  async function handleClearChat() {
    try {
      await api.clearChatHistory();
      setMessages([]);
    } catch {
      onNotify("error", "Не вдалося очистити чат.");
    }
  }

  return (
    <div className="space-y-4">
      <FilterBar
        title="AI-Аналіз"
        preset={preset}
        onPresetChange={onPresetChange}
        customStart={customStart}
        customEnd={customEnd}
        onCustomStartChange={onCustomStartChange}
        onCustomEndChange={onCustomEndChange}
        accounts={accounts}
        selectedAccountId={selectedAccountId}
        onAccountChange={onAccountChange}
      />

      {!hasGeminiKey && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[#26292E] bg-[#141619] px-4 py-3 text-[13px]">
          <span className="text-[#9CA3AF]">
            Для роботи AI-аналітика ({geminiModel}) додайте ключ Gemini API у налаштуваннях.
          </span>
          <button
            type="button"
            onClick={onGoSettings}
            className="rounded-[6px] bg-[#3B82F6] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#2563EB] transition-colors duration-150"
          >
            Перейти до налаштувань
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-stretch">
        <section className="xl:col-span-7 rounded-[8px] border border-[#26292E] bg-[#141619] flex flex-col xl:h-[560px]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#26292E] px-4 py-3">
            <div>
              <h2 className="text-[14px] font-medium text-[#F2F4F7]">Розбір витрат за період</h2>
              <div className="text-[12px] text-[#6B7280] tabular-nums">
                Модель: {geminiModel} · {formatDateShort(fromTs)} — {formatDateShort(toTs)}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {analyses.length > 1 && (
                <select
                  value={selectedAnalysis?.id ?? ""}
                  onChange={(e) => {
                    const found = analyses.find((a) => a.id === Number(e.target.value));
                    if (found) setSelectedAnalysis(found);
                  }}
                  aria-label="Історія розборів"
                  className="h-[32px] rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-2 text-[12px] text-[#9CA3AF] tabular-nums focus:border-[#3B82F6] focus:outline-none"
                >
                  {analyses.map((a) => (
                    <option key={a.id} value={a.id}>
                      {formatDateShort(a.period_from)} — {formatDateShort(a.period_to)}
                    </option>
                  ))}
                </select>
              )}

              <button
                type="button"
                disabled={analyzing || !hasGeminiKey}
                onClick={handleRunAnalysis}
                className="inline-flex h-[32px] whitespace-nowrap items-center gap-1.5 rounded-[6px] bg-[#3B82F6] px-3 text-[12px] font-medium text-white hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:bg-[#1A1D21] disabled:text-[#6B7280] disabled:border disabled:border-[#26292E] transition-colors duration-150"
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>{analyzing ? "Аналізую..." : "Зробити розбір за період"}</span>
              </button>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-4 min-h-[380px]">
            {analyzing ? (
              <div className="flex h-[320px] items-center justify-center text-[13px] text-[#9CA3AF]">
                Агрегація транзакцій і запит до {geminiModel}...
              </div>
            ) : selectedAnalysis ? (
              <SimpleMarkdown content={selectedAnalysis.content} />
            ) : (
              <div className="flex h-[320px] flex-col items-center justify-center text-center text-[13px] text-[#6B7280]">
                <p>Натисніть «Зробити розбір за період», щоб отримати звіт за 4 блоками:</p>
                <p className="mt-1 text-[12px]">
                  витоки коштів, регулярні підписки, аномалії та 3 дії для економії.
                </p>
              </div>
            )}
          </div>
        </section>

        <section className="xl:col-span-5 rounded-[8px] border border-[#26292E] bg-[#141619] flex flex-col h-[560px]">
          <div className="flex items-center justify-between border-b border-[#26292E] px-4 py-3">
            <h2 className="text-[14px] font-medium text-[#F2F4F7]">Чат за вашими даними</h2>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleClearChat}
                className="inline-flex items-center gap-1 rounded-[6px] px-2 py-1 text-[12px] text-[#9CA3AF] hover:bg-[#1A1D21] hover:text-[#F2F4F7] transition-colors duration-150"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Очистити</span>
              </button>
            )}
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {messages.length === 0 ? (
              <div className="space-y-3">
                <p className="text-[12px] text-[#9CA3AF]">
                  Запитайте про витрати, мерчантів, підписки або динаміку за місяцями. Приклади:
                </p>
                <div className="space-y-1.5">
                  {EXAMPLE_PROMPTS.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={!hasGeminiKey || sendingChat}
                      onClick={() => void handleSendChat(q)}
                      className="block w-full rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 py-2 text-left text-[12px] text-[#D1D5DB] hover:border-[#343840] hover:bg-[#1A1D21] disabled:opacity-50 transition-colors duration-150"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`rounded-[6px] border px-3 py-2.5 text-[13px] ${
                    m.role === "user"
                      ? "ml-6 border-[#343840] bg-[#1A1D21] text-[#F2F4F7]"
                      : "mr-2 border-[#26292E] bg-[#0B0C0E] text-[#D1D5DB]"
                  }`}
                >
                  <div className="mb-1 text-[11px] font-medium text-[#6B7280]">
                    {m.role === "user" ? "Ви" : geminiModel}
                  </div>
                  {m.role === "assistant" ? (
                    <SimpleMarkdown content={m.content} />
                  ) : (
                    <div className="whitespace-pre-wrap">{m.content}</div>
                  )}
                </div>
              ))
            )}
            {sendingChat && (
              <div className="mr-2 rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 py-2.5 text-[12px] text-[#9CA3AF]">
                Формую відповідь...
              </div>
            )}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendChat();
            }}
            className="border-t border-[#26292E] p-3 flex items-center gap-2"
          >
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Наприклад: скільки витрачено на таксі та каву?"
              disabled={sendingChat}
              className="h-[34px] flex-1 rounded-[6px] border border-[#26292E] bg-[#0B0C0E] px-3 text-[13px] text-[#F2F4F7] placeholder-[#6B7280] focus:border-[#3B82F6] focus:outline-none"
            />
            <button
              type="submit"
              disabled={sendingChat || !chatInput.trim() || !hasGeminiKey}
              className="inline-flex h-[34px] whitespace-nowrap items-center gap-1.5 rounded-[6px] bg-[#3B82F6] px-3 text-[12px] font-medium text-white hover:bg-[#2563EB] disabled:cursor-not-allowed disabled:bg-[#1A1D21] disabled:text-[#6B7280] disabled:border disabled:border-[#26292E] transition-colors duration-150"
            >
              <Send className="h-3.5 w-3.5" />
              <span>Надіслати</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
