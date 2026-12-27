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
import { useEffect, useRef } from "react";

import type { TableColumnLayout } from "@/components/ui/table-column-layout";
import {
  applyTableSettings,
  onTableSettingsChange,
  type TableRowSize,
} from "@/components/ui/use-table-layout";

import { useUserPreferences } from "./user-preferences-provider";

/** Longer than between two presses of an arrow key that resize a column. */
const SAVE_DELAY_MS = 800;

/**
 * Keeps the columns and the row height of lists with the person's account. Lists read them from
 * the browser, so they don't wait for the account and don't jump.
 */
export function TableSettingsSync() {
  const { isLoading, isError, preferences, update } = useUserPreferences();
  const isReady = !isLoading && !isError;
  const { tableRowSize, tableLayouts } = preferences;
  const isApplied = useRef(false);

  useEffect(() => {
    // Once. Later answers are to our own saves, and could undo a change made since.
    if (!isReady || isApplied.current) return;
    isApplied.current = true;
    applyTableSettings({ rowSize: tableRowSize, layouts: tableLayouts });
  }, [isReady, tableLayouts, tableRowSize]);

  useEffect(() => {
    if (!isReady) return;
    let rowSize: TableRowSize | undefined;
    let layouts: Record<string, TableColumnLayout> = {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    const send = () => {
      if (timer === undefined) return;
      clearTimeout(timer);
      timer = undefined;
      const patch = {
        ...(rowSize ? { tableRowSize: rowSize } : null),
        ...(Object.keys(layouts).length > 0 ? { tableLayouts: layouts } : null),
      };
      rowSize = undefined;
      layouts = {};
      // The provider says so when it can't save. The browser has the change either way.
      update(patch).catch(() => undefined);
    };
    const stop = onTableSettingsChange((change) => {
      rowSize = change.rowSize ?? rowSize;
      layouts = { ...layouts, ...change.layouts };
      clearTimeout(timer);
      timer = setTimeout(send, SAVE_DELAY_MS);
    });
    return () => {
      stop();
      send();
    };
  }, [isReady, update]);

  return null;
}
