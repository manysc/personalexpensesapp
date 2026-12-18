"use client";

import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import { useToast } from "@/components/ui/Toast";
import { useLookup } from "@/lib/lookups";
import { useState } from "react";

interface Props {
  selectedIds: Set<number>;
  onClear: () => void;
  onApplied: (updatedIds: number[]) => void;
}

type FieldName = "category" | "property_id" | "vehicle_id" | "comments";

const FIELD_LABELS: Record<FieldName, string> = {
  category: "Category",
  property_id: "Property",
  vehicle_id: "Vehicle",
  comments: "Comments",
};

/** The value picker starts here, so Apply does nothing until you choose. */
const UNCHOSEN = "";
/** Explicitly removing the field's value. */
const CLEAR = "__clear__";

const selectClass =
  "rounded-sm border border-gray-300 bg-white px-3 py-1.5 text-sm focus:border-blue-500 focus:outline-hidden focus:ring-2 focus:ring-blue-400 disabled:opacity-50";

export default function BulkEditBar({ selectedIds, onClear, onApplied }: Props) {
  const toast = useToast();
  const [field, setField] = useState<FieldName>("category");
  const [value, setValue] = useState(UNCHOSEN);
  const [commentsValue, setCommentsValue] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const categories = useLookup("categories");
  const properties = useLookup("rental-properties");
  const vehicles = useLookup("vehicles");

  const count = selectedIds.size;
  const clearing = field === "comments" ? commentsValue.trim() === "" : value === CLEAR;
  const ready = field === "comments" ? true : value !== UNCHOSEN;

  function chosenLabel(): string {
    if (clearing) return `clear ${FIELD_LABELS[field].toLowerCase()}`;
    if (field === "category") return `category “${value}”`;
    if (field === "property_id") return `property “${properties.find((p) => String(p.id) === value)?.alias ?? value}”`;
    if (field === "vehicle_id") return `vehicle “${vehicles.find((v) => String(v.id) === value)?.alias ?? value}”`;
    return "comments";
  }

  async function apply() {
    setSaving(true);
    const body: Record<string, unknown> = { ids: Array.from(selectedIds) };
    if (field === "category") body.category = clearing ? null : value;
    if (field === "property_id") body.property_id = clearing ? null : parseInt(value, 10);
    if (field === "vehicle_id") body.vehicle_id = clearing ? null : parseInt(value, 10);
    if (field === "comments") body.comments = commentsValue.trim() || null;

    try {
      const res = await fetch("/api/expenses/bulk-update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
      const updatedIds = (await res.json()) as number[];
      const n = updatedIds.length;
      toast.success(`Updated ${n} expense${n === 1 ? "" : "s"}: ${chosenLabel()}. They’re marked as edited, so imports won’t change them.`);
      setValue(UNCHOSEN);
      setCommentsValue("");
      onApplied(updatedIds);
      onClear();
    } catch (err) {
      toast.error(err instanceof Error ? `Couldn’t update the expenses (${err.message}).` : "Couldn’t update the expenses.");
      throw err;
    } finally {
      setSaving(false);
    }
  }

  if (count === 0) return null;

  const options = (items: { value: string; label: string }[]) => (
    <>
      <option value={UNCHOSEN} disabled>
        Choose…
      </option>
      {items.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
      <option value={CLEAR}>— Remove {FIELD_LABELS[field].toLowerCase()} —</option>
    </>
  );

  return (
    <div
      role="region"
      aria-label="Edit selected expenses"
      className="sticky top-16 z-30 flex flex-wrap items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm shadow-xs"
    >
      <span className="font-medium text-blue-900">{count} selected</span>
      <span aria-hidden className="text-blue-300">
        |
      </span>
      <label className="flex items-center gap-2 text-blue-900">
        Set
        <select
          value={field}
          onChange={(e) => {
            setField(e.target.value as FieldName);
            setValue(UNCHOSEN);
          }}
          className={selectClass}
          disabled={saving}
        >
          {(Object.keys(FIELD_LABELS) as FieldName[]).map((f) => (
            <option key={f} value={f}>
              {FIELD_LABELS[f]}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-2 text-blue-900">
        to
        {field === "comments" ? (
          <input
            type="text"
            value={commentsValue}
            onChange={(e) => setCommentsValue(e.target.value)}
            placeholder="Comments (empty removes them)"
            className={`${selectClass} min-w-[220px]`}
            disabled={saving}
          />
        ) : (
          <select value={value} onChange={(e) => setValue(e.target.value)} className={selectClass} disabled={saving}>
            {field === "category" && options(categories.map((c) => ({ value: c.name, label: c.name })))}
            {field === "property_id" && options(properties.map((p) => ({ value: String(p.id), label: p.alias })))}
            {field === "vehicle_id" && options(vehicles.map((v) => ({ value: String(v.id), label: v.alias })))}
          </select>
        )}
      </label>
      <Button
        variant="primary"
        size="sm"
        disabled={saving || !ready}
        onClick={() => (clearing ? setConfirmClear(true) : apply().catch(() => {}))}
      >
        {saving ? "Applying…" : `Apply to ${count}`}
      </Button>
      <Button size="sm" onClick={onClear} disabled={saving}>
        Cancel
      </Button>

      <ConfirmDialog
        open={confirmClear}
        title={`Remove ${FIELD_LABELS[field].toLowerCase()} from ${count} expense${count === 1 ? "" : "s"}?`}
        message={
          <p>
            The {FIELD_LABELS[field].toLowerCase()} on every selected expense will be emptied, and they’ll be marked as edited so imports won’t
            fill it back in.
          </p>
        }
        confirmLabel="Remove"
        destructive
        onCancel={() => setConfirmClear(false)}
        onConfirm={async () => {
          await apply();
          setConfirmClear(false);
        }}
      />
    </div>
  );
}
