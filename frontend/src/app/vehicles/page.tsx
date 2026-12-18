"use client";

import DueBadge from "@/components/DueBadge";
import Button from "@/components/ui/Button";
import ConfirmDialog from "@/components/ui/ConfirmDialog";
import Field, { inputClass } from "@/components/ui/Field";
import Modal from "@/components/ui/Modal";
import { EmptyState, ErrorState, LoadingState, PageHeader } from "@/components/ui/States";
import { useToast } from "@/components/ui/Toast";
import { formatDate } from "@/lib/format";
import { invalidateLookup } from "@/lib/lookups";
import { todayIso } from "@/lib/period";
import type { Vehicle, VehicleRequest, VehicleService, VehicleServiceRequest } from "@/types/expense";
import Link from "next/link";
import { useEffect, useState } from "react";

const EMPTY_VEHICLE: VehicleRequest = { alias: "", make: "", model: "", year: new Date().getFullYear(), registration_due_date: null };
const EMPTY_SERVICE: VehicleServiceRequest = { date: "", description: "", mileage: null };

interface ServicesState {
  items: VehicleService[];
  loading: boolean;
  error: string | null;
}

async function readError(res: Response): Promise<string> {
  const data = await res.json().catch(() => ({}));
  return (data as { detail?: string }).detail ?? `Error ${res.status}`;
}

export default function VehiclesPage() {
  const toast = useToast();
  const [vehicles, setVehicles] = useState<Vehicle[]>([]);
  const [reloadKey, setReloadKey] = useState(0);
  const [settled, setSettled] = useState<{ key: number; error: string | null } | null>(null);
  const loading = settled?.key !== reloadKey;
  const error = loading ? null : settled.error;

  // Vehicle form
  const [vehicleFormOpen, setVehicleFormOpen] = useState(false);
  const [editingVehicle, setEditingVehicle] = useState<Vehicle | null>(null);
  const [vehicleForm, setVehicleForm] = useState<VehicleRequest>(EMPTY_VEHICLE);
  const [savingVehicle, setSavingVehicle] = useState(false);
  const [vehicleFormError, setVehicleFormError] = useState<string | null>(null);
  const [vehicleToDelete, setVehicleToDelete] = useState<Vehicle | null>(null);

  // Services, per vehicle; several can be open at once
  const [expanded, setExpanded] = useState<Set<number>>(new Set());
  const [services, setServices] = useState<Record<number, ServicesState>>({});

  // Service form: which vehicle it's for, and the record being edited (null = new)
  const [serviceFor, setServiceFor] = useState<Vehicle | null>(null);
  const [editingService, setEditingService] = useState<VehicleService | null>(null);
  const [serviceForm, setServiceForm] = useState<VehicleServiceRequest>(EMPTY_SERVICE);
  const [savingService, setSavingService] = useState(false);
  const [serviceFormError, setServiceFormError] = useState<string | null>(null);
  const [serviceToDelete, setServiceToDelete] = useState<{ vehicle: Vehicle; service: VehicleService } | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/vehicles")
      .then((res) => {
        if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
        return res.json() as Promise<Vehicle[]>;
      })
      .then((data) => {
        if (cancelled) return;
        setVehicles(data);
        setSettled({ key: reloadKey, error: null });
      })
      .catch((err: unknown) => {
        if (!cancelled) setSettled({ key: reloadKey, error: err instanceof Error ? err.message : "Failed to load vehicles" });
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const reloadVehicles = () => {
    invalidateLookup("vehicles");
    setReloadKey((k) => k + 1);
  };

  function loadServices(vehicleId: number) {
    setServices((prev) => ({ ...prev, [vehicleId]: { items: prev[vehicleId]?.items ?? [], loading: true, error: null } }));
    fetch(`/api/vehicles/${vehicleId}/services`)
      .then((res) => {
        if (!res.ok) throw new Error(`Error ${res.status}: ${res.statusText}`);
        return res.json() as Promise<VehicleService[]>;
      })
      .then((data) => {
        const sorted = [...data].sort((a, b) => b.date.localeCompare(a.date));
        setServices((prev) => ({ ...prev, [vehicleId]: { items: sorted, loading: false, error: null } }));
      })
      .catch((err: unknown) => {
        setServices((prev) => ({
          ...prev,
          [vehicleId]: { items: prev[vehicleId]?.items ?? [], loading: false, error: err instanceof Error ? err.message : "Failed to load services" },
        }));
      });
  }

  function toggleServices(vehicleId: number) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(vehicleId)) next.delete(vehicleId);
      else next.add(vehicleId);
      return next;
    });
    if (!expanded.has(vehicleId) && !services[vehicleId]) loadServices(vehicleId);
  }

  // --- Vehicle CRUD ---
  function openVehicleForm(v: Vehicle | null) {
    setEditingVehicle(v);
    setVehicleForm(v ? { alias: v.alias, make: v.make, model: v.model, year: v.year, registration_due_date: v.registration_due_date } : EMPTY_VEHICLE);
    setVehicleFormError(null);
    setVehicleFormOpen(true);
  }

  const vehicleDirty =
    vehicleFormOpen &&
    JSON.stringify(vehicleForm) !==
      JSON.stringify(
        editingVehicle
          ? {
              alias: editingVehicle.alias,
              make: editingVehicle.make,
              model: editingVehicle.model,
              year: editingVehicle.year,
              registration_due_date: editingVehicle.registration_due_date,
            }
          : EMPTY_VEHICLE
      );

  async function handleVehicleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!vehicleForm.alias.trim()) return setVehicleFormError("Alias is required.");
    if (!vehicleForm.make.trim() || !vehicleForm.model.trim()) return setVehicleFormError("Make and model are required.");
    if (!vehicleForm.year || vehicleForm.year < 1900 || vehicleForm.year > 2100) return setVehicleFormError("Enter a year between 1900 and 2100.");
    setSavingVehicle(true);
    setVehicleFormError(null);
    try {
      const payload: VehicleRequest = {
        alias: vehicleForm.alias.trim(),
        make: vehicleForm.make.trim(),
        model: vehicleForm.model.trim(),
        year: vehicleForm.year,
        registration_due_date: vehicleForm.registration_due_date || null,
      };
      const res = await fetch(editingVehicle ? `/api/vehicles/${editingVehicle.id}` : "/api/vehicles", {
        method: editingVehicle ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await readError(res));
      toast.success(editingVehicle ? `Saved “${payload.alias}”.` : `Added “${payload.alias}”.`);
      setVehicleFormOpen(false);
      reloadVehicles();
    } catch (err: unknown) {
      setVehicleFormError(err instanceof Error ? err.message : "Failed to save vehicle");
    } finally {
      setSavingVehicle(false);
    }
  }

  async function handleDeleteVehicle(v: Vehicle) {
    const res = await fetch(`/api/vehicles/${v.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 204) throw new Error(await readError(res));
    setVehicleToDelete(null);
    setExpanded((prev) => {
      const next = new Set(prev);
      next.delete(v.id);
      return next;
    });
    toast.success(`Deleted “${v.alias}”.`);
    reloadVehicles();
  }

  // --- Service CRUD ---
  function openServiceForm(vehicle: Vehicle, svc: VehicleService | null) {
    setServiceFor(vehicle);
    setEditingService(svc);
    setServiceForm(svc ? { date: svc.date, description: svc.description, mileage: svc.mileage } : { ...EMPTY_SERVICE, date: todayIso() });
    setServiceFormError(null);
  }

  const closeServiceForm = () => {
    setServiceFor(null);
    setEditingService(null);
  };

  async function handleServiceSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!serviceFor) return;
    if (!serviceForm.date) return setServiceFormError("Date is required.");
    if (!serviceForm.description.trim()) return setServiceFormError("Description is required.");
    setSavingService(true);
    setServiceFormError(null);
    try {
      const payload: VehicleServiceRequest = { date: serviceForm.date, description: serviceForm.description.trim(), mileage: serviceForm.mileage };
      const url = editingService ? `/api/vehicles/${serviceFor.id}/services/${editingService.id}` : `/api/vehicles/${serviceFor.id}/services`;
      const res = await fetch(url, {
        method: editingService ? "PUT" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await readError(res));
      toast.success(editingService ? "Service record saved." : `Service added to “${serviceFor.alias}”.`);
      const vehicleId = serviceFor.id;
      closeServiceForm();
      setExpanded((prev) => new Set(prev).add(vehicleId));
      loadServices(vehicleId);
    } catch (err: unknown) {
      setServiceFormError(err instanceof Error ? err.message : "Failed to save service");
    } finally {
      setSavingService(false);
    }
  }

  async function handleDeleteService(vehicle: Vehicle, service: VehicleService) {
    const res = await fetch(`/api/vehicles/${vehicle.id}/services/${service.id}`, { method: "DELETE" });
    if (!res.ok && res.status !== 204) throw new Error(await readError(res));
    setServiceToDelete(null);
    toast.success("Service record deleted.");
    loadServices(vehicle.id);
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Vehicles"
        description="Registration due dates and maintenance history. Link expenses to a vehicle from an expense or with bulk edit."
        actions={
          <Button variant="primary" onClick={() => openVehicleForm(null)}>
            + Add vehicle
          </Button>
        }
      />

      {error && <ErrorState message={`Couldn’t load vehicles (${error}).`} onRetry={reloadVehicles} />}

      {loading && vehicles.length === 0 ? (
        <LoadingState />
      ) : vehicles.length === 0 && !error ? (
        <EmptyState title="No vehicles yet">Add one to track registration and maintenance.</EmptyState>
      ) : (
        <div className="space-y-3">
          {vehicles.map((vehicle) => {
            const open = expanded.has(vehicle.id);
            const svc = services[vehicle.id];
            const latestMileage = svc?.items.find((s) => s.mileage != null)?.mileage;
            return (
              <section key={vehicle.id} aria-labelledby={`vehicle-${vehicle.id}`} className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-xs">
                <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <h2 id={`vehicle-${vehicle.id}`} className="font-semibold text-gray-900">
                      {vehicle.alias}
                      <span className="ml-2 text-sm font-normal text-gray-600">
                        {vehicle.year} {vehicle.make} {vehicle.model}
                      </span>
                    </h2>
                    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-gray-700">
                      {vehicle.registration_due_date ? (
                        <>
                          Registration due {formatDate(vehicle.registration_due_date)}
                          <DueBadge date={vehicle.registration_due_date} />
                        </>
                      ) : (
                        <span className="text-gray-600">No registration date</span>
                      )}
                      {latestMileage != null && <span className="text-gray-600">· Last recorded {latestMileage.toLocaleString("en-US")} mi</span>}
                    </p>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Link href={`/expenses?vehicle_id=${vehicle.id}`} className="rounded-sm px-3 py-1 text-xs font-medium text-gray-700 hover:bg-gray-100">
                      View expenses
                    </Link>
                    <Button size="sm" onClick={() => toggleServices(vehicle.id)} aria-expanded={open} aria-controls={`services-${vehicle.id}`}>
                      {open ? "Hide maintenance" : "Maintenance"}
                    </Button>
                    <Button size="sm" onClick={() => openVehicleForm(vehicle)} aria-label={`Edit ${vehicle.alias}`}>
                      Edit
                    </Button>
                    <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setVehicleToDelete(vehicle)} aria-label={`Delete ${vehicle.alias}`}>
                      Delete
                    </Button>
                  </div>
                </div>

                {open && (
                  <div id={`services-${vehicle.id}`} className="space-y-3 border-t border-gray-100 bg-gray-50 px-4 py-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-gray-800">Maintenance history</h3>
                      <Button size="sm" onClick={() => openServiceForm(vehicle, null)}>
                        + Add service
                      </Button>
                    </div>
                    {svc?.error && <ErrorState message={`Couldn’t load maintenance records (${svc.error}).`} onRetry={() => loadServices(vehicle.id)} />}
                    {!svc || (svc.loading && svc.items.length === 0) ? (
                      <LoadingState className="py-4" />
                    ) : svc.items.length === 0 && !svc.error ? (
                      <p className="rounded-sm border border-dashed border-gray-300 bg-white p-6 text-center text-sm text-gray-600">No maintenance records yet.</p>
                    ) : (
                      <div className="overflow-x-auto rounded-md border border-gray-200 bg-white">
                        <table className="min-w-full divide-y divide-gray-100 text-sm">
                          <thead className="bg-gray-50">
                            <tr>
                              <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-gray-700">
                                Date
                              </th>
                              <th scope="col" className="px-3 py-2 text-left text-xs font-medium text-gray-700">
                                Description
                              </th>
                              <th scope="col" className="px-3 py-2 text-right text-xs font-medium text-gray-700">
                                Mileage
                              </th>
                              <th scope="col" className="px-3 py-2">
                                <span className="sr-only">Actions</span>
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-gray-50">
                            {svc.items.map((s) => (
                              <tr key={s.id} className="hover:bg-gray-50">
                                <td className="px-3 py-2 whitespace-nowrap text-gray-800">{formatDate(s.date)}</td>
                                <td className="px-3 py-2 text-gray-800">{s.description}</td>
                                <td className="px-3 py-2 text-right whitespace-nowrap text-gray-800 tabular-nums">
                                  {s.mileage != null ? s.mileage.toLocaleString("en-US") : <span className="text-gray-500">—</span>}
                                </td>
                                <td className="px-3 py-2 text-right whitespace-nowrap">
                                  <Button size="sm" variant="ghost" onClick={() => openServiceForm(vehicle, s)}>
                                    Edit
                                  </Button>
                                  <Button size="sm" variant="ghost" className="text-red-700" onClick={() => setServiceToDelete({ vehicle, service: s })}>
                                    Delete
                                  </Button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      <Modal
        open={vehicleFormOpen}
        title={editingVehicle ? `Edit ${editingVehicle.alias}` : "New vehicle"}
        onClose={() => setVehicleFormOpen(false)}
        dirty={vehicleDirty}
        footer={
          <>
            <Button onClick={() => setVehicleFormOpen(false)}>Cancel</Button>
            <Button type="submit" form="vehicle-form" variant="primary" disabled={savingVehicle}>
              {savingVehicle ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id="vehicle-form" onSubmit={handleVehicleSubmit} className="space-y-4">
          {vehicleFormError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {vehicleFormError}
            </p>
          )}
          <Field label="Alias" required>
            <input type="text" value={vehicleForm.alias} onChange={(e) => setVehicleForm({ ...vehicleForm, alias: e.target.value })} className={inputClass} placeholder="e.g. My Car" data-autofocus />
          </Field>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Make" required>
              <input type="text" value={vehicleForm.make} onChange={(e) => setVehicleForm({ ...vehicleForm, make: e.target.value })} className={inputClass} placeholder="e.g. Toyota" />
            </Field>
            <Field label="Model" required>
              <input type="text" value={vehicleForm.model} onChange={(e) => setVehicleForm({ ...vehicleForm, model: e.target.value })} className={inputClass} placeholder="e.g. Camry" />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <Field label="Year" required>
              <input
                type="number"
                min={1900}
                max={2100}
                value={vehicleForm.year || ""}
                onChange={(e) => setVehicleForm({ ...vehicleForm, year: Number(e.target.value) })}
                className={inputClass}
              />
            </Field>
            <Field label="Registration due">
              <input
                type="date"
                value={vehicleForm.registration_due_date ?? ""}
                onChange={(e) => setVehicleForm({ ...vehicleForm, registration_due_date: e.target.value || null })}
                className={inputClass}
              />
            </Field>
          </div>
        </form>
      </Modal>

      <Modal
        open={serviceFor !== null}
        title={editingService ? "Edit service record" : `Add service to ${serviceFor?.alias ?? ""}`}
        onClose={closeServiceForm}
        footer={
          <>
            <Button onClick={closeServiceForm}>Cancel</Button>
            <Button type="submit" form="service-form" variant="primary" disabled={savingService}>
              {savingService ? "Saving…" : "Save"}
            </Button>
          </>
        }
      >
        <form id="service-form" onSubmit={handleServiceSubmit} className="space-y-4">
          {serviceFormError && (
            <p role="alert" className="rounded-md border border-red-200 bg-red-50 p-3 text-sm text-red-800">
              {serviceFormError}
            </p>
          )}
          <Field label="Date" required>
            <input type="date" value={serviceForm.date} onChange={(e) => setServiceForm({ ...serviceForm, date: e.target.value })} className={inputClass} />
          </Field>
          <Field label="Description" required>
            <input
              type="text"
              value={serviceForm.description}
              onChange={(e) => setServiceForm({ ...serviceForm, description: e.target.value })}
              className={inputClass}
              placeholder="e.g. Oil change"
              data-autofocus
            />
          </Field>
          <Field label="Mileage" hint="Odometer reading at the service.">
            <input
              type="number"
              min={0}
              value={serviceForm.mileage ?? ""}
              onChange={(e) => setServiceForm({ ...serviceForm, mileage: e.target.value ? Number(e.target.value) : null })}
              className={inputClass}
              placeholder="e.g. 45000"
            />
          </Field>
        </form>
      </Modal>

      <ConfirmDialog
        open={vehicleToDelete !== null}
        title={`Delete ${vehicleToDelete?.alias ?? "vehicle"}?`}
        message={<p>“{vehicleToDelete?.alias}” and its maintenance history will be removed. Its expenses stay, unlinked. This can’t be undone.</p>}
        confirmLabel="Delete vehicle"
        destructive
        onCancel={() => setVehicleToDelete(null)}
        onConfirm={() => handleDeleteVehicle(vehicleToDelete!)}
      />
      <ConfirmDialog
        open={serviceToDelete !== null}
        title="Delete this service record?"
        message={
          <p>
            “{serviceToDelete?.service.description}” on {serviceToDelete ? formatDate(serviceToDelete.service.date) : ""} will be removed from{" "}
            {serviceToDelete?.vehicle.alias}. This can’t be undone.
          </p>
        }
        confirmLabel="Delete record"
        destructive
        onCancel={() => setServiceToDelete(null)}
        onConfirm={() => handleDeleteService(serviceToDelete!.vehicle, serviceToDelete!.service)}
      />
    </div>
  );
}
