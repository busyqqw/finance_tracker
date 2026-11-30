export type NavTab = "dashboard" | "ai" | "settings";

export type PeriodPreset = "7d" | "30d" | "current_month" | "prev_month" | "custom";

export interface Account {
  id: string;
  name: string;
  type: string;
  currency_code: number;
  currency_str?: string;
  currency_symbol?: string;
  balance: number;
  credit_limit: number;
  masked_pan: string | null;
  is_tracked: boolean;
  is_demo: boolean;
  updated_at: number;
}

export interface Transaction {
  id: string;
  account_id: string;
  account_name: string;
  time: number;
  description: string;
  mcc: number;
  amount: number;
  operation_amount: number;
  currency_code: number;
  currency_str: string;
  currency_symbol: string;
  cashback_amount: number;
  balance: number;
  hold: boolean;
  comment: string | null;
  auto_category: string;
  manual_category: string | null;
  category: string;
  is_demo: boolean;
}

export interface ExtraBalance {
  currency_code: number;
  currency_str: string;
  currency_symbol: string;
  balance: number;
}

export interface DailyPoint {
  date: string;
  label: string;
  expense: number;
  income: number;
}

export interface CategoryStat {
  category: string;
  amount_minor: number;
  amount: number;
  percent: number;
  count: number;
}

export interface AnalyticsResponse {
  currency_code: number;
  currency_str: string;
  currency_symbol: string;
  total_balance: number;
  extra_balances: ExtraBalance[];
  total_expense: number;
  total_income: number;
  avg_daily_expense: number;
  tx_count: number;
  primary_tx_count: number;
  daily_series: DailyPoint[];
  by_category: CategoryStat[];
}

export interface SettingsResponse {
  has_monobank_token: boolean;
  monobank_token_masked: string;
  monobank_client_name: string;
  has_gemini_api_key: boolean;
  gemini_api_key_masked: string;
  gemini_model: string;
  accounts: Account[];
  categories: string[];
  sync_cooldown_remaining: number;
  last_sync_at: number | null;
  has_demo_data: boolean;
}

export interface SyncStatusResponse {
  cooldown_remaining_sec: number;
  last_sync_at: number | null;
  can_sync: boolean;
}

export interface AiAnalysis {
  id: number;
  account_id: string | null;
  period_from: number;
  period_to: number;
  model: string;
  content: string;
  created_at: number;
}

export interface AiChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  created_at: number;
}
