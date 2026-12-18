export interface Expense {
  id: number;
  date: string;
  bank: string;
  description: string;
  debit: number | null;
  credit: number | null;
  category: string | null;
  overridden: boolean;
  comments: string | null;
  property_id: number | null;
  vehicle_id: number | null;
  receipt_filename: string | null;
  balanced_date: string | null;
  amortize_months: number | null;
  amortize_start_date: string | null;
}

export interface ExpenseListResponse {
  total: number;
  limit: number;
  offset: number;
  items: Expense[];
}

export interface ExpenseFilters {
  bank: string;
  category: string;
  date_from: string;
  date_to: string;
  description: string;
  comments: string;
  property_id: string;
  vehicle_id: string;
  overridden_only: boolean;
  /** No category, or "Other". */
  uncategorized: boolean;
  /** Net amount (debit - credit) bounds, as typed. */
  amount_min: string;
  amount_max: string;
  sort: ExpenseSort;
  order: "asc" | "desc";
}

export type ExpenseSort = "date" | "amount" | "description" | "category";

export interface RentalProperty {
  id: number;
  alias: string;
  address: string;
  tenant: string | null;
  lease_renewal_date: string | null;
  payment_day: number | null;
  monthly_rent: number | null;
}

export interface RentalPropertyRequest {
  alias: string;
  address: string;
  tenant: string | null;
  lease_renewal_date: string | null;
  payment_day: number | null;
  monthly_rent: number | null;
}

/** expense = spending; income; transfer = money moving between your own accounts (left out of both). */
export type CategoryKind = "expense" | "income" | "transfer";

export interface Category {
  id: number;
  name: string;
  keywords: string[];
  kind: CategoryKind;
  updated_expenses?: number;
}

/** One row of GET /expenses/summary: a month × category × property total (amortized). */
export interface SummaryItem {
  month: string;
  category: string;
  property: string | null;
  /** debits - credits: positive = spending, negative = income. */
  total: number;
  debits: number;
  credits: number;
}

export interface CoverageResponse {
  first_date: string | null;
  last_date: string | null;
  months: { month: string; transactions: number; last_date: string }[];
  years: { year: string; months_with_data: string[] }[];
}

export interface Vehicle {
  id: number;
  alias: string;
  make: string;
  model: string;
  year: number;
  registration_due_date: string | null;
}

export interface VehicleRequest {
  alias: string;
  make: string;
  model: string;
  year: number;
  registration_due_date: string | null;
}

export interface VehicleService {
  id: number;
  vehicle_id: number;
  date: string;
  description: string;
  mileage: number | null;
}

export interface VehicleServiceRequest {
  date: string;
  description: string;
  mileage: number | null;
}

export interface ActionItem {
  id: number;
  action_key: string;
  type:
    | "rent_unpaid"
    | "utility_changed"
    | "statement_unverified"
    | "statement_not_stored"
    | "statement_not_imported";
  property_id: number | null;
  month: string;
  message: string;
  status: "open" | "resolved";
  created_at: string;
  resolved_at: string | null;
}
