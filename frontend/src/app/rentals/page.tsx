"use client";

import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Field, { inputClass } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import DueBadge from "@/components/DueBadge";
import { formatDate, formatMoney } from "@/lib/format";
import { invalidateLookup } from "@/lib/lookups";
import type { RentalProperty, RentalPropertyRequest } from "@/types/expense";
import Link from "next/link";
import { useEffect, useState } from "react";

const EMPTY_FORM: RentalPropertyRequest = {
  alias: "",
  address: "",
  tenant: null,
  lease_renewal_date: null,
  payment_day: null,
  monthly_rent: null,
};

function toForm(prop: RentalProperty): RentalPropertyRequest {
  return {
    alias: prop.alias,
    address: prop.address,
    tenant: prop.tenant,
    lease_renewal_date: prop.lease_renewal_date,
    payment_day: prop.payment_day,
    monthly_rent: prop.monthly_rent,
  };
}

export default function RentalPropertiesPage() {
  const toast = useToast();
  const [properties, setProperties] = useState<RentalProperty[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  // The reload that finished, and its error; loading while it isn't the current one.
  const [settled, setSettled] = useState<{ key: number; error: string | null } | null>(null);
  const loading = settled?.key !== reloadKey;
  const error = loading ? null : settled.error;

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<RentalProperty | null>(null);
  const [form, setForm] = useState<RentalPropertyRequest>(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toDelete, setToDelete] = useState<RentalProperty | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/rental-properties")
      .then((res) => {
        if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
        return res.json() as Promise<RentalProperty[]>;
      })
      .then((data) => {
        if (cancelled) return;
        setProperties(data);
        setSettled({ key: reloadKey, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSettled({ key: reloadKey, error: err instanceof Error ? err.message : "Failed to load properties" });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reload = () => {
    invalidateLookup("rental-properties");
    setReloadKey((k) => k + 1);
  };

  function openCreate() {
    setEditing(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setShowForm(true);
  }

  function openEdit(prop: RentalProperty) {
    setEditing(prop);
    setForm(toForm(prop));
    setFormError(null);
    setShowForm(true);
  }

  function closeForm() {
    setShowForm(false);
    setEditing(null);
    setFormError(null);
  }

  const dirty = showForm && JSON.stringify(form) !== JSON.stringify(editing ? toForm(editing) : EMPTY_FORM);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.alias.trim() || !form.address.trim()) {
      setFormError("Alias and address are required.");
      return;
    }
    setSaving(true);
    setFormError(null);
    const previousTenant = editing?.tenant ?? null;
    try {
      const payload: RentalPropertyRequest = {
        alias: form.alias.trim(),
        address: form.address.trim(),
        tenant: form.tenant?.trim() || null,
        lease_renewal_date: form.lease_renewal_date || null,
        payment_day: form.payment_day,
        monthly_rent: form.monthly_rent,
      };
      const res = await fetch(editing ? `/api/rental-properties/${editing.id}` : "/api/rental-properties", {
        method: editing ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error((data as { detail?: string }).detail ?? `Error ${res.status}`);
      }
      const saved: RentalProperty = await res.json();
      toast.success(editing ? `Saved “${saved.alias}”.` : `Added “${saved.alias}”.`);

      // A new or changed tenant links their rent payments to this property.
      const tenantChanged = editing !== null && payload.tenant && payload.tenant !== previousTenant;
      if (tenantChanged) {
        try {
          const syncRes = await fetch(`/api/rental-properties/${saved.id}/sync-expenses`, { method: "POST" });
          if (!syncRes.ok) throw new Error(String(syncRes.status));
          const syncData = (await syncRes.json()) as { updated: number };
          toast.info(`${syncData.updated} rent payment${syncData.updated === 1 ? "" : "s"} linked to “${saved.alias}” by tenant name.`);
        } catch {
          toast.error(`Saved, but linking “${saved.alias}”’s rent payments by tenant name failed. Edit the property again to retry.`);
        }
      }

      closeForm();
      reload();
    } catch (err: unknown) {
      setFormError(err instanceof Error ? err.message : "Failed to save property");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(prop: RentalProperty) {
    const res = await fetch(`/api/rental-properties/${prop.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 204) {
      const data = await res.json().catch(() => ({}));
      throw new Error((data as { detail?: string }).detail ?? `Error ${res.status}`);
    }
    setToDelete(null);
    toast.success(`Deleted “${prop.alias}”.`);
    reload();
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Rental properties"
        description="Tenants link rent payments to a property; monthly rent and payment day drive the Business dashboard and unpaid-rent alerts."
        actions={
          <Button variant="primary" onClick={openCreate}>
            + Add property
          </Button>
        }
      />

      {error && <ErrorState message={`Couldn’t load properties (${error}).`} onRetry={reload} />}

      {loading && properties.length === 0 ? (
        <LoadingState />
      ) : properties.length === 0 && !error ? (
        <EmptyState title="No rental properties yet">Add one to track its rent, costs and net operating income.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-gray-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-gray-200 text-sm">
            <thead className="bg-gray-50">
              <tr>
                {["Alias", "Address", "Tenant", "Monthly rent", "Payment day", "Lease renewal", ""].map((h, i) => (
                  <th key={i} scope="col" className={`px-4 py-3 font-medium text-gray-700 ${i === 3 ? "text-right" : "text-left"}`}>
                    {h || <span className="sr-only">Actions</span>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {properties.map((prop) => (
                <tr key={prop.id} className="hover:bg-gray-50">
                  <td className="px-4 py-3 font-medium text-gray-900">{prop.alias}</td>
                  <td className="px-4 py-3 text-gray-700">{prop.address}</td>
                  <td className="px-4 py-3 text-gray-700">{prop.tenant ?? <span className="text-gray-500">—</span>}</td>
                  <td className="px-4 py-3 text-right text-gray-900 tabular-nums">
                    {prop.monthly_rent != null ? (
                      formatMoney(prop.monthly_rent)
                    ) : (
                      <button type="button" onClick={() => openEdit(prop)} className="text-xs font-medium text-blue-700 hover:underline">
                        Set rent
                      </button>
                    )}
                  </td>
                  <td className="px-4 py-3 text-gray-700">{prop.payment_day != null ? `Day ${prop.payment_day}` : <span className="text-gray-500">—</span>}</td>
                  <td className="px-4 py-3 text-gray-700">
                    {prop.lease_renewal_date ? (
                      <span className="flex flex-wrap items-center gap-2">
                        {formatDate(prop.lease_renewal_date)}
                        <DueBadge date={prop.lease_renewal_date} soonDays={60} />
                      </span>
                    ) : (
                      <span className="text-gray-500">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2 whitespace-nowrap">
                      <Link href={`/expenses?property_id=${prop.id}`} className="rounded-sm px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                        View expenses
                      </Link>
                      <Button size="sm" onClick={() => openEdit(prop)} aria-label={`Edit ${prop.alias}`}>
                        Edit
                      </Button>
                      <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setToDelete(prop)} aria-label={`Delete ${prop.alias}`}>
                        Delete
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={showForm}
        title={editing ? `Edit ${editing.alias}` : "New property"}
        onClose={closeForm}
        dirty={dirty}
        footer={
          <>
            <Button onClick={closeForm}>Cancel</Button>
            <Button type="submit" form="property-form" variant="primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id="property-form" onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {formError}
            </p>
          )}
          <Field label="Alias" required>
            <input type="text" value={form.alias} onChange={(e) => setForm({ ...form, alias: e.target.value })} className={inputClass} placeholder="e.g. Downtown Apt" data-autofocus />
          </Field>
          <Field label="Address" required>
            <input type="text" value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className={inputClass} placeholder="e.g. 123 Main St, City, State" />
          </Field>
          <Field label="Tenant" hint="Names as they appear in rent payments (e.g. “Jose Soto & Andrea Zepeda”); used to link them to this property.">
            <input type="text" value={form.tenant ?? ""} onChange={(e) => setForm({ ...form, tenant: e.target.value || null })} className={inputClass} placeholder="e.g. John Doe" />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Monthly rent" hint="Expected rent; the Business dashboard compares it with what was collected.">
              <input
                type="number"
                min={0}
                step="0.01"
                inputMode="decimal"
                value={form.monthly_rent ?? ""}
                onChange={(e) => setForm({ ...form, monthly_rent: e.target.value === "" ? null : Number(e.target.value) })}
                className={inputClass}
                placeholder="e.g. 1850"
              />
            </Field>
            <Field label="Payment day" hint="Day of the month rent is due (1–31).">
              <input
                type="number"
                min={1}
                max={31}
                value={form.payment_day ?? ""}
                onChange={(e) => setForm({ ...form, payment_day: e.target.value ? Number(e.target.value) : null })}
                className={inputClass}
                placeholder="e.g. 1"
              />
            </Field>
          </div>
          <Field label="Lease renewal date">
            <input type="date" value={form.lease_renewal_date ?? ""} onChange={(e) => setForm({ ...form, lease_renewal_date: e.target.value || null })} className={inputClass} />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.alias ?? "property"}?`}
        message={
          <p>
            “{toDelete?.alias}” will be removed. Its expenses stay, but they will no longer be linked to a property. This can’t be undone.
          </p>
        }
        confirmLabel="Delete property"
        destructive
        onCancel={() => setToDelete(null)}
        onConfirm={() => handleDelete(toDelete!)}
      />
    </div>
  );
}
