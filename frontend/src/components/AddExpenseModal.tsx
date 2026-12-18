"use client";

import Button from "@/components/ui/Button";
import Field, { inputClass } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { useLookup } from "@/lib/lookups";
import { todayIso } from "@/lib/period";
import type { Expense } from "@/types/expense";
import Image from "next/image";
import { useRef, useState } from "react";

interface Props {
  onClose: () => void;
  onSuccess: (expense: Expense) => void;
}

/**
 * Manual entry, usually cash. Only cash entries can have their amounts edited later, so cash is the
 * default; other banks are for a transaction a statement missed.
 */
export default function AddExpenseModal({ onClose, onSuccess }: Props) {
  const toast = useToast();
  const [date, setDate] = useState(todayIso);
  const [bank, setBank] = useState("cash");
  const [description, setDescription] = useState("");
  const [debit, setDebit] = useState("");
  const [credit, setCredit] = useState("");
  const [category, setCategory] = useState("");
  const [propertyId, setPropertyId] = useState("");
  const [vehicleId, setVehicleId] = useState("");
  const [comments, setComments] = useState("");
  const [balancedDate, setBalancedDate] = useState("");

  const banks = Array.from(new Set(["cash", ...useLookup("banks")])).sort();
  const categories = useLookup("categories").map((c) => c.name);
  const properties = useLookup("rental-properties");
  const vehicles = useLookup("vehicles");

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [receiptPreview, setReceiptPreview] = useState<string | null>(null);
  const receiptInputRef = useRef<HTMLInputElement>(null);

  const dirty = Boolean(description || debit || credit || category || propertyId || vehicleId || comments || balancedDate || receiptFile);

  function handleReceiptChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0] ?? null;
    setReceiptFile(file);
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptPreview(file && file.type.startsWith("image/") ? URL.createObjectURL(file) : null);
  }

  function handleReceiptClear() {
    setReceiptFile(null);
    if (receiptPreview) URL.revokeObjectURL(receiptPreview);
    setReceiptPreview(null);
    if (receiptInputRef.current) receiptInputRef.current.value = "";
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!date || !bank || !description.trim()) {
      setError("Date, bank, and description are required.");
      return;
    }
    if (debit === "" && credit === "") {
      setError("Enter the amount spent (debit) or received (credit).");
      return;
    }
    if (debit !== "" && credit !== "") {
      setError("Enter either a debit or a credit, not both.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const body: Record<string, unknown> = {
        date,
        bank,
        description: description.trim(),
        debit: debit !== "" ? Number(debit) : null,
        credit: credit !== "" ? Number(credit) : null,
        category: category || null,
        property_id: propertyId ? Number(propertyId) : null,
        vehicle_id: vehicleId ? Number(vehicleId) : null,
        comments: comments || null,
        balanced_date: balancedDate || null,
      };
      const res = await fetch("/api/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data?.detail ?? `Error ${res.status}: ${res.statusText}`);
      }
      const created: Expense = await res.json();
      let finalExpense = created;
      if (receiptFile) {
        const formData = new FormData();
        formData.append("receipt", receiptFile);
        const uploadRes = await fetch(`/api/expenses/${created.id}/receipt`, { method: "POST", body: formData }).catch(() => null);
        if (uploadRes?.ok) finalExpense = await uploadRes.json();
        else toast.error("The expense was added, but the receipt didn’t upload. Attach it again from the expense.");
      }
      toast.success(`Added “${created.description}”.`);
      onSuccess(finalExpense);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create expense");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal
      open
      title="Add expense"
      description="For cash and anything a statement missed. Imported transactions arrive through Import."
      onClose={onClose}
      dirty={dirty}
      size="lg"
      footer={
        <>
          <Button onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button type="submit" form="add-expense-form" variant="primary" disabled={saving}>
            {saving ? "Saving…" : "Add expense"}
          </Button>
        </>
      }
    >
      <form id="add-expense-form" onSubmit={handleSubmit} className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        {error && (
          <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800 sm:col-span-2">
            {error}
          </p>
        )}
        <Field label="Date" required>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} disabled={saving} required />
        </Field>
        <Field label="Bank" required hint={bank === "cash" ? undefined : "Only cash entries can have their amounts edited later."}>
          <select value={bank} onChange={(e) => setBank(e.target.value)} className={inputClass} disabled={saving} required>
            {banks.map((b) => (
              <option key={b} value={b}>
                {b}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Description" required className="sm:col-span-2">
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
            disabled={saving}
            placeholder="e.g. Farmers market"
            required
            data-autofocus
          />
        </Field>
        <Field label="Spent (debit, USD)">
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={debit}
            onChange={(e) => setDebit(e.target.value)}
            className={inputClass}
            disabled={saving || credit !== ""}
            placeholder="0.00"
          />
        </Field>
        <Field label="Received (credit, USD)">
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            value={credit}
            onChange={(e) => setCredit(e.target.value)}
            className={inputClass}
            disabled={saving || debit !== ""}
            placeholder="0.00"
          />
        </Field>
        <Field label="Category">
          <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass} disabled={saving}>
            <option value="">— none —</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Rental property">
          <select value={propertyId} onChange={(e) => setPropertyId(e.target.value)} className={inputClass} disabled={saving}>
            <option value="">— none —</option>
            {properties.map((p) => (
              <option key={p.id} value={String(p.id)}>
                {p.alias}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Vehicle">
          <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} className={inputClass} disabled={saving}>
            <option value="">— none —</option>
            {vehicles.map((v) => (
              <option key={v.id} value={String(v.id)}>
                {v.alias}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Count in month of" hint="Optional: report it in another month (balanced date).">
          <input type="date" value={balancedDate} onChange={(e) => setBalancedDate(e.target.value)} className={inputClass} disabled={saving} />
        </Field>
        <Field label="Comments" className="sm:col-span-2">
          <textarea value={comments} onChange={(e) => setComments(e.target.value)} rows={2} className={inputClass} placeholder="Optional notes…" disabled={saving} />
        </Field>

        <div className="flex flex-col gap-1 sm:col-span-2">
          <span className="text-xs font-medium text-gray-700">Receipt (optional)</span>
          {receiptFile ? (
            <div className="flex items-center gap-3 rounded-sm border border-gray-200 bg-gray-50 px-3 py-2">
              {receiptPreview ? (
                // A blob: URL of the picked file; next/image serves it as-is, without the optimizer.
                <Image src={receiptPreview} alt="Receipt preview" width={40} height={40} className="h-10 w-10 shrink-0 rounded-sm object-cover" />
              ) : (
                <svg viewBox="0 0 16 16" fill="currentColor" className="h-8 w-8 shrink-0 text-gray-500" aria-hidden="true">
                  <path d="M2 3.5A1.5 1.5 0 0 1 3.5 2h6.879a1.5 1.5 0 0 1 1.06.44l2.122 2.12a1.5 1.5 0 0 1 .439 1.061V12.5A1.5 1.5 0 0 1 12.5 14h-9A1.5 1.5 0 0 1 2 12.5v-9Z" />
                </svg>
              )}
              <span className="flex-1 truncate text-sm text-gray-800" title={receiptFile.name}>
                {receiptFile.name}
              </span>
              <button
                type="button"
                onClick={handleReceiptClear}
                disabled={saving}
                className="shrink-0 rounded-sm px-2 py-0.5 text-xs font-medium text-gray-700 hover:bg-gray-200 disabled:opacity-50"
              >
                Remove
              </button>
            </div>
          ) : (
            <label className="flex cursor-pointer items-center gap-2 rounded-sm border border-dashed border-gray-300 px-3 py-2 text-sm text-gray-700 focus-within:ring-2 focus-within:ring-blue-400 hover:border-blue-400 hover:text-blue-700">
              <span aria-hidden>+</span>
              Attach a receipt (image or PDF)
              <input ref={receiptInputRef} type="file" className="sr-only" accept="image/*,.pdf" onChange={handleReceiptChange} disabled={saving} />
            </label>
          )}
        </div>
      </form>
    </Modal>
  );
}
