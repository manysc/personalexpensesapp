"use client";

import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Field, { inputClass } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import SegmentedControl from "@/components/ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { invalidateLookup } from "@/lib/lookups";
import type { Category, CategoryKind } from "@/types/expense";
import Link from "next/link";
import { useEffect, useState } from "react";

interface FormState {
  name: string;
  keywords: string;
  kind: CategoryKind;
}

const EMPTY_FORM: FormState = { name: "", keywords: "", kind: "expense" };

const KIND_LABELS: Record<CategoryKind, string> = { expense: "Spending", income: "Income", transfer: "Transfer" };
const KIND_HINTS: Record<CategoryKind, string> = {
  expense: "Counts toward spending.",
  income: "Counts toward income (rent received, payroll).",
  transfer: "Money moving between your own accounts: left out of spending and income.",
};
const KIND_PILL: Record<CategoryKind, string> = {
  expense: "bg-gray-100 text-gray-800",
  income: "bg-green-100 text-green-900",
  transfer: "bg-violet-100 text-violet-900",
};

const toForm = (cat: Category): FormState => ({ name: cat.name, keywords: cat.keywords.join("\n"), kind: cat.kind ?? "expense" });
// A space at the end of a keyword is kept: "DINER " matches "BB DINER TUCSON" but not "DINERO".
const parseKeywords = (text: string) =>
  text
    .split("\n")
    .map((k) => k.trimStart())
    .filter(Boolean);

export default function CategoriesPage() {
  const toast = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [settled, setSettled] = useState<{ key: number; error: string | null } | null>(null);
  const loading = settled?.key !== reloadKey;
  const error = loading ? null : settled.error;

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Category | null>(null);
  const [form, setForm] = useState<FormState>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [toDelete, setToDelete] = useState<Category | null>(null);
  const [seeding, setSeeding] = useState(false);
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<"name" | "order">("name");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/categories")
      .then((res) => {
        if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
        return res.json() as Promise<Category[]>;
      })
      .then((data) => {
        if (cancelled) return;
        setCategories(data);
        setSettled({ key: reloadKey, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSettled({ key: reloadKey, error: err instanceof Error ? err.message : "Failed to load categories" });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = () => {
    invalidateLookup("categories");
    setReloadKey((k) => k + 1);
  };

  // Imports try categories in id order and the first keyword match wins.
  const matchOrder = new Map([...categories].sort((a, b) => a.id - b.id).map((c, i) => [c.id, i + 1]));
  const q = query.trim().toLowerCase();
  const visible = categories
    .filter((c) => !q || c.name.toLowerCase().includes(q) || c.keywords.some((k) => k.toLowerCase().includes(q)))
    .sort((a, b) => (sortBy === "order" ? a.id - b.id : a.name.localeCompare(b.name)));

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(cat: Category) {
    setEditing(cat);
    setForm(toForm(cat));
    setFormError(null);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setFormError(null);
  }

  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(editing ? toForm(editing) : EMPTY_FORM);
  const keywordChanges = (() => {
    if (!editing) return { added: 0, removed: 0 };
    const before = new Set(editing.keywords);
    const after = new Set(parseKeywords(form.keywords));
    return {
      added: [...after].filter((k) => !before.has(k)).length,
      removed: [...before].filter((k) => !after.has(k)).length,
    };
  })();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      setFormError("Category name is required.");
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const payload = { name: form.name.trim(), keywords: parseKeywords(form.keywords), kind: form.kind };
      const res = await fetch(editing ? `/api/categories/${editing.id}` : "/api/categories", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { detail?: string }).detail ?? `Error ${res.status}`);
      }
      const saved = (await res.json()) as Category;
      closeForm();
      reload();
      if (editing && saved.updated_expenses != null) {
        const n = saved.updated_expenses;
        toast.success(
          n > 0 ? `Saved “${saved.name}”. ${n} expense${n === 1 ? "" : "s"} re-categorized.` : `Saved “${saved.name}”. No expenses needed re-categorizing.`
        );
      } else {
        toast.success(`Created “${saved.name}”.`);
      }
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to save category");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(cat: Category) {
    const res = await fetch(`/api/categories/${cat.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 204) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { detail?: string }).detail ?? `Error ${res.status}`);
    }
    setToDelete(null);
    toast.success(`Deleted “${cat.name}”.`);
    reload();
  }

  async function handleSeed() {
    setSeeding(true);
    try {
      const res = await fetch("/api/categories/seed", { method: "POST" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { detail?: string }).detail ?? `Error ${res.status}`);
      }
      const data = (await res.json()) as { inserted: number; skipped: number };
      toast.success(`Added ${data.inserted} built-in categor${data.inserted === 1 ? "y" : "ies"}; ${data.skipped} already existed.`);
      reload();
    } catch (err: unknown) {
      toast.error(err instanceof Error ? `Couldn’t add the built-in categories (${err.message}).` : "Couldn’t add the built-in categories.");
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Categories"
        description="Imports categorize a transaction by the first category, in match order, with a keyword found in its description (case-sensitive)."
        actions={
          <>
            <Button onClick={handleSeed} disabled={seeding}>
              {seeding ? "Adding…" : "Add built-in categories"}
            </Button>
            <Button variant="primary" onClick={openCreate}>
              + Add category
            </Button>
          </>
        }
      />

      {error && <ErrorState message={`Couldn’t load categories (${error}).`} onRetry={reload} />}

      {categories.length > 0 && (
        <div className="flex flex-wrap items-center gap-3">
          <label className="sr-only" htmlFor="category-search">
            Search categories and keywords
          </label>
          <input
            id="category-search"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search names and keywords…"
            className={`${inputClass} max-w-xs`}
          />
          <SegmentedControl
            label="Sort categories"
            size="sm"
            value={sortBy}
            onChange={setSortBy}
            options={[
              { value: "name", label: "By name" },
              { value: "order", label: "By match order" },
            ]}
          />
          <span className="text-xs text-gray-600">
            {visible.length} of {categories.length}
          </span>
        </div>
      )}

      {loading && categories.length === 0 ? (
        <LoadingState />
      ) : categories.length === 0 && !error ? (
        <EmptyState title="No categories yet">Add the built-in categories to start, or create your own.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th scope="col" className="w-16 px-4 py-3 text-left font-medium text-gray-700" title="Imports try categories in this order; the first match wins">
                  Order
                </th>
                <th scope="col" className="w-48 px-4 py-3 text-left font-medium text-gray-700">
                  Name
                </th>
                <th scope="col" className="w-28 px-4 py-3 text-left font-medium text-gray-700">
                  Kind
                </th>
                <th scope="col" className="px-4 py-3 text-left font-medium text-gray-700">
                  Keywords
                </th>
                <th scope="col" className="w-48 px-4 py-3">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {visible.map((cat) => (
                <tr key={cat.id} className="align-top hover:bg-gray-50">
                  <td className="px-4 py-3 text-gray-600 tabular-nums">#{matchOrder.get(cat.id)}</td>
                  <td className="px-4 py-3 font-medium text-gray-900">{cat.name}</td>
                  <td className="px-4 py-3">
                    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-medium ${KIND_PILL[cat.kind ?? "expense"]}`}>
                      {KIND_LABELS[cat.kind ?? "expense"]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-gray-700">
                    <div className="flex flex-wrap gap-1">
                      {cat.keywords.map((kw) => (
                        <span
                          key={kw}
                          className={`inline-block rounded-sm px-1.5 py-0.5 font-mono text-xs ${
                            q && kw.toLowerCase().includes(q) ? "bg-yellow-100 text-gray-900" : "bg-gray-100 text-gray-800"
                          }`}
                        >
                          {kw}
                        </span>
                      ))}
                      {cat.keywords.length === 0 && <span className="text-xs text-gray-500">No keywords: only manual assignments</span>}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2 whitespace-nowrap">
                      <Link href={`/expenses?category=${encodeURIComponent(cat.name)}`} className="rounded-sm px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                        View expenses
                      </Link>
                      <Button size="sm" onClick={() => openEdit(cat)} aria-label={`Edit ${cat.name}`}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setToDelete(cat)} aria-label={`Delete ${cat.name}`}>
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={5} className="px-4 py-8 text-center text-sm text-gray-600">
                    No category or keyword matches “{query}”.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={showForm}
        title={editing ? `Edit ${editing.name}` : "New category"}
        onClose={closeForm}
        dirty={dirty}
        size="lg"
        footer={
          <>
            <Button onClick={closeForm} disabled={saving}>
              Cancel
            </Button>
            <Button type="submit" form="category-form" variant="primary" disabled={saving}>
              {saving ? "Saving…" : editing ? "Save changes" : "Create"}
            </Button>
          </>
        }
      >
        <form id="category-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {formError}
            </p>
          )}
          <Field label="Name" required hint={editing ? "Renaming updates expenses you haven’t edited by hand." : undefined}>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className={inputClass}
              placeholder="e.g. Groceries"
              disabled={saving}
              data-autofocus
            />
          </Field>
          <fieldset>
            <legend className="text-xs font-medium text-gray-700">Kind</legend>
            <div className="mt-1 flex flex-col gap-1.5">
              {(Object.keys(KIND_LABELS) as CategoryKind[]).map((k) => (
                <label key={k} className="flex items-start gap-2 text-sm text-gray-800">
                  <input
                    type="radio"
                    name="kind"
                    value={k}
                    checked={form.kind === k}
                    onChange={() => setForm((f) => ({ ...f, kind: k }))}
                    className="mt-0.5 accent-blue-600"
                  />
                  <span>
                    <span className="font-medium">{KIND_LABELS[k]}</span> <span className="text-gray-600">— {KIND_HINTS[k]}</span>
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
          <Field label="Keywords (one per line)" hint="Case-sensitive text found in transaction descriptions, e.g. WALMART. A space at the end counts as part of the keyword.">
            <textarea
              value={form.keywords}
              onChange={(e) => setForm((f) => ({ ...f, keywords: e.target.value }))}
              rows={10}
              className={`${inputClass} font-mono`}
              placeholder={"WALMART\nHEB\nGROCERY"}
              disabled={saving}
            />
          </Field>
          {editing && (keywordChanges.added > 0 || keywordChanges.removed > 0) && (
            <p className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              Saving re-applies the {keywordChanges.added > 0 ? `${keywordChanges.added} added` : ""}
              {keywordChanges.added > 0 && keywordChanges.removed > 0 ? " and " : ""}
              {keywordChanges.removed > 0 ? `${keywordChanges.removed} removed` : ""} keyword
              {keywordChanges.added + keywordChanges.removed === 1 ? "" : "s"} to existing expenses, the way an import would. Expenses you edited by
              hand are not changed.
            </p>
          )}
        </form>
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.name ?? "category"}?`}
        message={
          <p>
            “{toDelete?.name}” and its keywords will be removed. Expenses already in it keep the name, but future imports won’t use it. This can’t be
            undone.
          </p>
        }
        confirmLabel="Delete category"
        destructive
        onCancel={() => setToDelete(null)}
        onConfirm={() => handleDelete(toDelete!)}
      />
    </div>
  );
}
