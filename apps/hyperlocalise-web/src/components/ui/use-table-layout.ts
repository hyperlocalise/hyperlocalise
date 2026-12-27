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
  DEFAULT_TABLE_COLUMN_LAYOUT,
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

/** What a person changed in a list, for the app to keep with their account. */
export type TableSettingsChange = {
  rowSize?: TableRowSize;
  /** By list id. A list that was reset has an empty layout. */
  layouts?: Readonly<Record<string, TableColumnLayout>>;
};

const changeListeners = new Set<(change: TableSettingsChange) => void>();

function announce(change: TableSettingsChange) {
  for (const listener of changeListeners) listener(change);
}

/** Tells the app each time a person changes a list here, not when `applyTableSettings` does. */
export function onTableSettingsChange(listener: (change: TableSettingsChange) => void) {
  changeListeners.add(listener);
  return () => {
    changeListeners.delete(listener);
  };
}

/** Puts what the person set up in another browser in place. Lists it doesn't name stay as they are. */
export function applyTableSettings({
  rowSize,
  layouts = {},
}: {
  rowSize?: TableRowSize;
  /** As the account has them, so not checked yet. */
  layouts?: Readonly<Record<string, unknown>>;
}) {
  const put = (key: string, value: string | null) => {
    if (read(key) !== value) save(key, value);
  };
  if (rowSize) put(ROW_SIZE_KEY, rowSize);
  for (const [listId, value] of Object.entries(layouts)) {
    put(layoutKey(listId), layoutText(parseTableColumnLayout(value)));
  }
}

const layoutText = (layout: TableColumnLayout) =>
  isDefaultTableColumnLayout(layout) ? null : JSON.stringify(layout);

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
  const setRowSize = useCallback(
    (next: TableRowSize) => {
      setValue(next);
      announce({ rowSize: next });
    },
    [setValue],
  );
  return [rowSize, setRowSize] as const;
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

/** The columns of the list with this id, kept in this browser, and by the app with the person's account. */
export function useTableLayout(listId: string): TableLayoutState {
  const [value, setValue] = useSaved(layoutKey(listId));
  const [rowSize, onRowSizeChange] = useTableRowSizePreference();
  const [sort, onSortChange] = useState<TableSort | null>(null);
  const layout = useMemo(() => parseLayout(value), [value]);
  const saveLayout = (next: TableColumnLayout) => {
    setValue(layoutText(next));
    announce({ layouts: { [listId]: next } });
  };

  return {
    layout,
    onLayoutChange: (change) => saveLayout({ ...parseLayout(read(layoutKey(listId))), ...change }),
    rowSize,
    onRowSizeChange,
    sort,
    onSortChange,
    isChanged: !isDefaultTableColumnLayout(layout),
    onReset: () => saveLayout(DEFAULT_TABLE_COLUMN_LAYOUT),
  };
}

const TableRowSizeContext = createContext<TableRowSize | null>(null);

/** Tells cells how tall their row is. */
export const TableRowSizeProvider = TableRowSizeContext.Provider;

/** The row size of the list around it, or null outside of one. */
export function useTableRowSize() {
  return use(TableRowSizeContext);
}
