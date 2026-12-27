"use client";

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
import { createContext, use, useCallback, useMemo, useState, useSyncExternalStore } from "react";

import {
  readBrowserLocalStorageItem,
  removeBrowserLocalStorageItem,
  writeBrowserLocalStorageItem,
} from "@/lib/primitives/browser-local-storage/browser-local-storage";

import {
  isDefaultTableColumnLayout,
  parseTableColumnLayout,
  type TableColumnLayout,
  type TableSort,
} from "./table-column-layout";

/** `compact` is one line of 36px. `comfortable` is two lines of 56px. */
export type TableRowSize = "compact" | "comfortable";

const ROW_SIZE_KEY = "table-row-size:v1";
const layoutKey = (listId: string) => `table-columns:${listId}:v1`;

/*
 * Every list on the page reads the same saved values, so changing the row size in one changes all.
 * Kept in memory too, for browsers that don't let us store anything.
 */
const saved = new Map<string, string | null>();
const listeners = new Set<() => void>();

function read(key: string) {
  if (!saved.has(key)) saved.set(key, readBrowserLocalStorageItem(key));
  return saved.get(key) ?? null;
}

function save(key: string, value: string | null) {
  saved.set(key, value);
  if (value === null) removeBrowserLocalStorageItem(key);
  else writeBrowserLocalStorageItem(key, value);
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  const onStorage = (event: StorageEvent) => {
    // Another tab changed it.
    if (event.key === null) saved.clear();
    else saved.delete(event.key);
    listener();
  };
  listeners.add(listener);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", onStorage);
  };
}

function useSaved(key: string) {
  const value = useSyncExternalStore(
    subscribe,
    () => read(key),
    () => null,
  );
  return [value, useCallback((next: string | null) => save(key, next), [key])] as const;
}

function parseLayout(text: string | null) {
  try {
    return parseTableColumnLayout(JSON.parse(text ?? "null"));
  } catch {
    return parseTableColumnLayout(null);
  }
}

/** The row size that this person picked for every list. */
export function useTableRowSizePreference() {
  const [value, setValue] = useSaved(ROW_SIZE_KEY);
  const rowSize: TableRowSize = value === "comfortable" ? "comfortable" : "compact";
  return [rowSize, setValue as (next: TableRowSize) => void] as const;
}

/** How a person has set up one list, and how to change it. */
export type TableLayoutState = {
  layout: TableColumnLayout;
  onLayoutChange: (change: Partial<TableColumnLayout>) => void;
  rowSize: TableRowSize;
  onRowSizeChange: (rowSize: TableRowSize) => void;
  /** Only for lists that sort in the browser. */
  sort: TableSort | null;
  onSortChange: (sort: TableSort | null) => void;
  isChanged: boolean;
  onReset: () => void;
};

/** The columns of the list with this id, kept for this person in this browser. */
export function useTableLayout(listId: string): TableLayoutState {
  const [value, setValue] = useSaved(layoutKey(listId));
  const [rowSize, onRowSizeChange] = useTableRowSizePreference();
  const [sort, onSortChange] = useState<TableSort | null>(null);
  const layout = useMemo(() => parseLayout(value), [value]);

  return {
    layout,
    onLayoutChange: (change) => {
      const next = { ...parseLayout(read(layoutKey(listId))), ...change };
      setValue(isDefaultTableColumnLayout(next) ? null : JSON.stringify(next));
    },
    rowSize,
    onRowSizeChange,
    sort,
    onSortChange,
    isChanged: !isDefaultTableColumnLayout(layout),
    onReset: () => setValue(null),
  };
}

const TableRowSizeContext = createContext<TableRowSize | null>(null);

/** Tells cells how tall their row is. */
export const TableRowSizeProvider = TableRowSizeContext.Provider;

/** The row size of the list around it, or null outside of one. */
export function useTableRowSize() {
  return use(TableRowSizeContext);
}
