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
import { useRef } from "react";

/**
 * Returns the value from an earlier render while it holds the same JSON content, so data
 * rebuilt on every fetch (arrays and plain objects from a response) does not change the
 * identity of the callbacks and memos that depend on it.
 */
export function useStableValue<T>(next: T): T {
  const stable = useRef({ value: next, key: JSON.stringify(next) ?? "" });
  if (stable.current.value !== next) {
    const key = JSON.stringify(next) ?? "";
    if (key !== stable.current.key) {
      stable.current = { value: next, key };
    }
  }
  return stable.current.value;
}
