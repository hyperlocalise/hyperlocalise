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
import { useSyncExternalStore } from "react";

// Seven products side by side need about this much. Kept in step with compare-matrix.module.css.
const FEW_COLUMNS = "(max-width: 899.98px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia(FEW_COLUMNS);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

/** Whether there is only room to compare with one product at a time. False on the server. */
export function useFewColumns() {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(FEW_COLUMNS).matches,
    () => false,
  );
}
