"use client";

import type { Category, RentalProperty, Vehicle } from "@/types/expense";
import { useEffect, useState } from "react";

/**
 * Categories, properties, vehicles and banks change rarely but almost every page needs them.
 * One request per list per page load, shared by every component; pages that edit a list call
 * `invalidateLookup` so the next reader refetches.
 */
type LookupName = "categories" | "rental-properties" | "vehicles" | "banks";

interface LookupTypes {
  categories: Category[];
  "rental-properties": RentalProperty[];
  vehicles: Vehicle[];
  banks: string[];
}

const cache = new Map<LookupName, Promise<unknown>>();

export function loadLookup<K extends LookupName>(name: K): Promise<LookupTypes[K]> {
  let pending = cache.get(name) as Promise<LookupTypes[K]> | undefined;
  if (!pending) {
    pending = fetch(`/api/${name}`).then((r) => {
      if (!r.ok) throw new Error(`Error ${r.status} loading ${name}`);
      return r.json() as Promise<LookupTypes[K]>;
    });
    pending.catch(() => cache.delete(name));
    cache.set(name, pending);
  }
  return pending;
}

export function invalidateLookup(name: LookupName): void {
  cache.delete(name);
}

/** The list, or [] until it loads (and if it fails). */
export function useLookup<K extends LookupName>(name: K): LookupTypes[K] {
  const [value, setValue] = useState<LookupTypes[K]>([] as unknown as LookupTypes[K]);
  useEffect(() => {
    let cancelled = false;
    loadLookup(name)
      .then((v) => {
        if (!cancelled) setValue(v);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [name]);
  return value;
}

export function useAliasMap(name: "rental-properties" | "vehicles"): Record<number, string> {
  const list = useLookup(name) as { id: number; alias: string }[];
  const map: Record<number, string> = {};
  for (const item of list) map[item.id] = item.alias;
  return map;
}
