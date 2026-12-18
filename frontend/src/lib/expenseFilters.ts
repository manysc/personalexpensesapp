import type { ExpenseFilters, ExpenseSort } from "@/types/expense";
import { formatDate, formatMoney } from "./format";

export const EMPTY_FILTERS: ExpenseFilters = {
  bank: "",
  category: "",
  date_from: "",
  date_to: "",
  description: "",
  comments: "",
  property_id: "",
  vehicle_id: "",
  overridden_only: false,
  uncategorized: false,
  amount_min: "",
  amount_max: "",
  sort: "date",
  order: "desc",
};

const SORTS: ExpenseSort[] = ["date", "amount", "description", "category"];

export function filtersFromParams(params: URLSearchParams): ExpenseFilters {
  const sort = params.get("sort") as ExpenseSort | null;
  return {
    bank: params.get("bank") ?? "",
    category: params.get("category") ?? "",
    date_from: params.get("date_from") ?? "",
    date_to: params.get("date_to") ?? "",
    description: params.get("description") ?? "",
    comments: params.get("comments") ?? "",
    property_id: params.get("property_id") ?? "",
    vehicle_id: params.get("vehicle_id") ?? "",
    overridden_only: params.get("overridden_only") === "true",
    uncategorized: params.get("uncategorized") === "true",
    amount_min: params.get("amount_min") ?? "",
    amount_max: params.get("amount_max") ?? "",
    sort: sort && SORTS.includes(sort) ? sort : "date",
    order: params.get("order") === "asc" ? "asc" : "desc",
  };
}

/** Query parameters for GET /api/expenses (and the page URL); defaults are left out. */
export function filtersToParams(f: ExpenseFilters): URLSearchParams {
  const params = new URLSearchParams();
  const text: (keyof ExpenseFilters)[] = [
    "bank",
    "category",
    "date_from",
    "date_to",
    "description",
    "comments",
    "property_id",
    "vehicle_id",
    "amount_min",
    "amount_max",
  ];
  for (const key of text) {
    const v = String(f[key] ?? "").trim();
    if (v) params.set(key, v);
  }
  if (f.overridden_only) params.set("overridden_only", "true");
  if (f.uncategorized) params.set("uncategorized", "true");
  if (f.sort !== "date") params.set("sort", f.sort);
  if (f.order !== "desc") params.set("order", f.order);
  return params;
}

export interface ActiveFilter {
  key: string;
  label: string;
  /** The filters without this one. */
  without: (f: ExpenseFilters) => ExpenseFilters;
}

/** One removable chip per active filter, worded for people. */
export function activeFilters(
  f: ExpenseFilters,
  propertyMap: Record<number, string>,
  vehicleMap: Record<number, string>
): ActiveFilter[] {
  const chips: ActiveFilter[] = [];
  const add = (key: string, label: string, clear: Partial<ExpenseFilters>) =>
    chips.push({ key, label, without: (cur) => ({ ...cur, ...clear }) });

  if (f.date_from || f.date_to) {
    const label =
      f.date_from && f.date_to
        ? `${formatDate(f.date_from)} – ${formatDate(f.date_to)}`
        : f.date_from
          ? `From ${formatDate(f.date_from)}`
          : `Until ${formatDate(f.date_to)}`;
    add("dates", label, { date_from: "", date_to: "" });
  }
  if (f.bank) add("bank", `Bank: ${f.bank}`, { bank: "" });
  if (f.category) add("category", `Category: ${f.category}`, { category: "" });
  if (f.property_id) add("property", `Property: ${propertyMap[Number(f.property_id)] ?? `#${f.property_id}`}`, { property_id: "" });
  if (f.vehicle_id) add("vehicle", `Vehicle: ${vehicleMap[Number(f.vehicle_id)] ?? `#${f.vehicle_id}`}`, { vehicle_id: "" });
  if (f.description) add("description", `Description has “${f.description}”`, { description: "" });
  if (f.comments) add("comments", `Comments have “${f.comments}”`, { comments: "" });
  if (f.amount_min || f.amount_max) {
    const min = f.amount_min ? formatMoney(Number(f.amount_min)) : null;
    const max = f.amount_max ? formatMoney(Number(f.amount_max)) : null;
    add("amount", min && max ? `Amount ${min} – ${max}` : min ? `Amount ≥ ${min}` : `Amount ≤ ${max}`, {
      amount_min: "",
      amount_max: "",
    });
  }
  if (f.uncategorized) add("uncategorized", "Uncategorized only", { uncategorized: false });
  if (f.overridden_only) add("overridden", "Manually edited only", { overridden_only: false });
  return chips;
}

export function isUncategorized(category: string | null): boolean {
  return !category || category === "Other";
}
