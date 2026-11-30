import type {
  Account,
  AiAnalysis,
  AiChatMessage,
  AnalyticsResponse,
  SettingsResponse,
  SyncStatusResponse,
  Transaction,
} from "../types";

export class ApiError extends Error {
  status: number;
  retryAfter?: number;

  constructor(message: string, status: number, retryAfter?: number) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter;
  }
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: {
      "Content-Type": "application/json",
      ...(options?.headers ?? {}),
    },
    ...options,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = typeof data.detail === "string" ? data.detail : `HTTP ${res.status}`;
    const retryAfter = typeof data.retry_after === "number" ? data.retry_after : undefined;
    throw new ApiError(detail, res.status, retryAfter);
  }
  return data as T;
}

export const api = {
  getSettings: () => request<SettingsResponse>("/api/settings"),

  connectMonobank: (token?: string) =>
    request<{
      ok: boolean;
      client_name: string;
      accounts: Account[];
      monobank_token_masked: string;
    }>("/api/settings/monobank", {
      method: "POST",
      body: JSON.stringify({ token: token || null }),
    }),

  updateTrackedAccounts: (trackedIds: string[]) =>
    request<{ ok: boolean; tracked_count: number }>("/api/settings/accounts", {
      method: "PATCH",
      body: JSON.stringify({ tracked_ids: trackedIds }),
    }),

  saveGeminiSettings: (apiKey: string | undefined, model: string) =>
    request<{
      ok: boolean;
      has_gemini_api_key: boolean;
      gemini_api_key_masked: string;
      gemini_model: string;
    }>("/api/settings/gemini", {
      method: "POST",
      body: JSON.stringify({ api_key: apiKey || null, model }),
    }),

  testGemini: (apiKey?: string, model?: string) =>
    request<{ ok: boolean; model: string; latency_ms: number; reply: string }>(
      "/api/settings/gemini/test",
      {
        method: "POST",
        body: JSON.stringify({ api_key: apiKey || null, model: model || null }),
      }
    ),

  loadDemoData: () =>
    request<{ ok: boolean; accounts: number; transactions: number }>("/api/settings/demo/load", {
      method: "POST",
    }),

  clearDemoData: () =>
    request<{ ok: boolean; deleted_accounts: number; deleted_transactions: number }>(
      "/api/settings/demo",
      { method: "DELETE" }
    ),

  getAccounts: (trackedOnly = false) =>
    request<{ items: Account[] }>(`/api/accounts?tracked_only=${trackedOnly}`),

  getSyncStatus: () => request<SyncStatusResponse>("/api/sync/status"),

  syncStatement: (accountId: string, fromTs: number, toTs: number) =>
    request<{
      ok: boolean;
      account_id: string;
      account_name: string;
      fetched: number;
      inserted: number;
      updated: number;
      cooldown_remaining_sec: number;
    }>("/api/sync", {
      method: "POST",
      body: JSON.stringify({ account_id: accountId, from_ts: fromTs, to_ts: toTs }),
    }),

  getAnalytics: (
    fromTs: number,
    toTs: number,
    accountId: string,
    excludeTransfers = false,
    netRefunds = false
  ) =>
    request<AnalyticsResponse>(
      `/api/analytics?from_ts=${fromTs}&to_ts=${toTs}&account_id=${encodeURIComponent(
        accountId
      )}&exclude_transfers=${excludeTransfers}&net_refunds=${netRefunds}`
    ),

  getTransactions: (params: {
    from_ts: number;
    to_ts: number;
    account_id: string;
    category: string;
    tx_type: string;
    search: string;
    sort_by: "time" | "amount";
    sort_dir: "asc" | "desc";
    limit: number;
    offset: number;
  }) => {
    const qs = new URLSearchParams({
      from_ts: String(params.from_ts),
      to_ts: String(params.to_ts),
      account_id: params.account_id,
      category: params.category,
      tx_type: params.tx_type,
      search: params.search,
      sort_by: params.sort_by,
      sort_dir: params.sort_dir,
      limit: String(params.limit),
      offset: String(params.offset),
    });
    return request<{ items: Transaction[]; total: number }>(`/api/transactions?${qs.toString()}`);
  },

  updateTransactionCategory: (txId: string, category: string) =>
    request<{ ok: boolean; id: string; category: string }>(
      `/api/transactions/${encodeURIComponent(txId)}/category`,
      {
        method: "PATCH",
        body: JSON.stringify({ category }),
      }
    ),

  runAiAnalysis: (fromTs: number, toTs: number, accountId: string) =>
    request<{ ok: boolean } & AiAnalysis>("/api/ai/analyze", {
      method: "POST",
      body: JSON.stringify({ from_ts: fromTs, to_ts: toTs, account_id: accountId }),
    }),

  getAiAnalyses: () => request<{ items: AiAnalysis[] }>("/api/ai/analyses"),

  getChatHistory: () => request<{ items: AiChatMessage[] }>("/api/ai/chat"),

  sendChatMessage: (message: string, accountId: string) =>
    request<{ ok: boolean; id: number; role: "assistant"; content: string; model: string; created_at: number }>(
      "/api/ai/chat",
      {
        method: "POST",
        body: JSON.stringify({ message, account_id: accountId }),
      }
    ),

  clearChatHistory: () =>
    request<{ ok: boolean }>("/api/ai/chat", { method: "DELETE" }),
};
