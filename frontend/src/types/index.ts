export interface UserPreferences {
  locale: 'bn' | 'en';
  numeral_style: 'bn' | 'en';
  font_family: 'hind' | 'noto' | 'inter';
  theme: 'light' | 'dark' | 'system';
  timezone: string;
  privacy_mode: boolean;
}

export interface User {
  id: number;
  name: string;
  email: string;
  phone: string | null;
  star_balance: number;
  pin_enabled: boolean;
  pin_verified: boolean;
  two_factor_enabled: boolean;
  preferences: UserPreferences;
  created_at: string;
}

export interface AccountSettings {
  custom_currency_symbol: string;
  auto_category_enabled: boolean;
  multi_currency_enabled: boolean;
  carryover_mode: 'none' | 'net_balance' | 'wallet_balances';
  sms_enabled: boolean;
  sms_template: string;
}

export interface Account {
  id: number;
  owner_id: number;
  name: string;
  kind: 'personal' | 'business' | 'family';
  base_currency: string;
  is_archived: boolean;
  role: 'owner' | 'admin' | 'editor' | 'viewer';
  settings?: AccountSettings;
  created_at: string;
}

export interface Wallet {
  id: number;
  account_id: number;
  name: string;
  type: 'cash' | 'bank' | 'mfs' | 'card' | 'other';
  currency: string;
  opening_balance: string;
  current_balance: string;
  is_archived: boolean;
  color: string | null;
  created_at: string;
}

export interface WalletTransaction {
  id: number;
  wallet_id: number;
  wallet_name?: string;
  direction: 'in' | 'out';
  amount: string;
  currency: string;
  source_type: string;
  source_id: number | null;
  transfer_group_id: string | null;
  note: string | null;
  occurred_at: string;
}

export interface Category {
  id: number;
  account_id: number;
  parent_id: number | null;
  name: string;
  name_bn: string | null;
  type: 'income' | 'expense' | 'both';
  icon: string | null;
  color: string | null;
  is_default: boolean;
}

export interface Transaction {
  id: number;
  account_id: number;
  type: 'income' | 'expense';
  amount: string;
  currency: string;
  exchange_rate: string;
  base_amount: string;
  category_id: number | null;
  category?: Category | null;
  wallet_id: number | null;
  wallet?: Wallet | null;
  description: string | null;
  receipt_url?: string | null;
  occurred_at: string;
  created_at: string;
}

export interface DashboardSummary {
  month: string;
  carryover_mode: 'none' | 'net_balance' | 'wallet_balances';
  opening_balance: string;
  total_income: string;
  total_expense: string;
  net_balance: string;
  closing_balance: string;
  period_wallet_in?: string;
  period_wallet_out?: string;
  period_adjustments?: string;
  transaction_count: number;
  category_breakdown: {
    category_id: number | null;
    category_name: string;
    type: 'income' | 'expense';
    total: string;
  }[];
  transactions: {
    data: Transaction[];
    current_page: number;
    last_page: number;
    total: number;
  };
}

export interface Person {
  id: number;
  account_id: number;
  name: string;
  phone: string | null;
  notes: string | null;
}

export interface DueRecord {
  id: number;
  account_id: number;
  person_id: number;
  person?: Person;
  direction: 'receivable' | 'payable';
  amount: string;
  settled_amount: string;
  remaining_amount: string;
  currency: string;
  status: 'open' | 'partial' | 'settled';
  due_date: string | null;
  note: string | null;
  occurred_at: string;
}

export interface PaginationMeta {
  current_page: number;
  last_page: number;
  per_page: number;
  total: number;
}

export interface DueSummaryResponse {
  summary: {
    receivable_total: string;
    payable_total: string;
    net_total: string;
    open_count: number;
  };
  dues: DueRecord[];
  meta?: PaginationMeta;
}

