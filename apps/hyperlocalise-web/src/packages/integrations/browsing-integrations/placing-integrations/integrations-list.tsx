/*
 * Copyright (c) 2026 Hyperlocalise Pty Ltd
 *
 * Use of this software is governed by the Business Source License 1.1
 * included in this application's LICENSE file.
 *
 * Change Date: Four years after publication of the applicable version.
 *
 * On the Change Date, in accordance with the Business Source License, use
 * of this software will be governed by the GNU General Public License
 * Version 2.0 or later.
 */
"use client";

import {
  createContext,
  use,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { Box } from "@/components/ui/layout/box";

import type { ConnectionStateName } from "../connection-state";
import {
  compareInUse,
  emptyListing,
  placeOf,
  type ListedIntegration,
  type Listing,
} from "./integrations-listing";

type IntegrationsListValue = {
  listing: Listing;
  search: string;
  report: (id: string, integration: ListedIntegration | null) => void;
  slots: Readonly<Record<string, HTMLElement>>;
  setSlot: (id: string, element: HTMLElement | null) => void;
};

const IntegrationsListContext = createContext<IntegrationsListValue | null>(null);
const CategoryContext = createContext({ id: "", name: "" });

function withKey<Value>(record: Readonly<Record<string, Value>>, key: string, value: Value | null) {
  if ((record[key] ?? null) === value) return record;
  const { [key]: _previous, ...others } = record;
  return value === null ? others : { ...others, [key]: value };
}

/**
 * Lets every row say how it is doing, so that the page can put it where people look for it. Each
 * row loads its own connection, so nothing above it knows which ones are in use.
 */
export function useIntegrationsList(search: string): IntegrationsListValue {
  const [listing, setListing] = useState<Listing>(emptyListing);
  const [slots, setSlots] = useState<Readonly<Record<string, HTMLElement>>>({});
  const report = useCallback((id: string, integration: ListedIntegration | null) => {
    setListing((current) => {
      const integrations = withKey(current.integrations, id, integration);
      const isSettled =
        current.isSettled ||
        (Object.keys(integrations).length > 0 &&
          Object.values(integrations).every(({ isLoading }) => !isLoading));
      return { integrations, isSettled };
    });
  }, []);
  const setSlot = useCallback(
    (id: string, element: HTMLElement | null) =>
      setSlots((current) => withKey(current, id, element)),
    [],
  );
  return useMemo(
    () => ({ listing, search, report, slots, setSlot }),
    [listing, search, report, slots, setSlot],
  );
}

export function IntegrationsListProvider({
  value,
  children,
}: {
  value: IntegrationsListValue;
  children: ReactNode;
}) {
  return <IntegrationsListContext value={value}>{children}</IntegrationsListContext>;
}

export function IntegrationsCategoryProvider({
  id,
  name,
  children,
}: {
  id: string;
  name: string;
  children: ReactNode;
}) {
  const category = useMemo(() => ({ id, name }), [id, name]);
  return <CategoryContext value={category}>{children}</CategoryContext>;
}

/** The rows of one part of the page, in the order people see them. */
export function listedIn({ listing, search }: IntegrationsListValue, place: "in-use" | "soon") {
  return Object.entries(listing.integrations)
    .filter(([, integration]) => placeOf(integration, listing.isSettled, search) === place)
    .toSorted(([, first], [, second]) =>
      place === "in-use" ? compareInUse(first, second) : first.name.localeCompare(second.name),
    )
    .map(([id]) => id);
}

/** False while a category has nothing to show, because its products are in use or don't match. */
export function hasProducts({ listing, search }: IntegrationsListValue, categoryId: string) {
  const listed = Object.values(listing.integrations);
  // Before the rows report, such as on the server, every category shows.
  if (listed.length === 0) return true;
  return listed.some(
    (integration) =>
      integration.categoryId === categoryId &&
      placeOf(integration, listing.isSettled, search) === "category",
  );
}

/** Where a row that belongs outside its category shows up. */
export function IntegrationSlot({ id }: { id: string }) {
  const setSlot = use(IntegrationsListContext)?.setSlot;
  const ref = useCallback(
    (element: HTMLDivElement | null) => setSlot?.(id, element),
    [id, setSlot],
  );
  return <Box ref={ref} />;
}

/**
 * Where the row shows: `in-use` and `soon` with the element to render it in, or `category` in its
 * own place. `hidden` when the search leaves it out. A row on its own, outside the page, is never
 * moved.
 */
export function useIntegrationPlace({
  name,
  description,
  state,
  needsAttention,
  isLoading,
  comingSoon,
  isOpen,
}: {
  name: string;
  description: string;
  state: ConnectionStateName | null;
  needsAttention: boolean;
  isLoading: boolean;
  comingSoon: boolean;
  /** Its settings are open. The row then stays put, also when people connect it there. */
  isOpen: boolean;
}) {
  const id = useId();
  const list = use(IntegrationsListContext);
  const category = use(CategoryContext);
  const report = list?.report;
  const isInUse = state !== null;
  const latest = useMemo<ListedIntegration>(
    () => ({
      name,
      description,
      categoryId: category.id,
      categoryName: category.name,
      isInUse,
      needsAttention,
      isLoading,
      comingSoon,
    }),
    [name, description, category, isInUse, needsAttention, isLoading, comingSoon],
  );
  const [integration, setIntegration] = useState(latest);
  if (integration !== latest && (!isOpen || integration.isLoading)) setIntegration(latest);
  useLayoutEffect(() => {
    report?.(id, integration);
  }, [report, id, integration]);
  useLayoutEffect(() => () => report?.(id, null), [report, id]);

  if (!list) return { place: "alone", slot: null } as const;
  return {
    place: placeOf(integration, list.listing.isSettled, list.search),
    slot: list.slots[id] ?? null,
  } as const;
}
