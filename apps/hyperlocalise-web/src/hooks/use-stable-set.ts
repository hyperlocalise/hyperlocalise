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

/** Whether two sets hold the same members, whatever order they were added in. */
export function hasSameMembers<T>(a: ReadonlySet<T>, b: ReadonlySet<T>): boolean {
  if (a === b) {
    return true;
  }
  if (a.size !== b.size) {
    return false;
  }
  for (const member of a) {
    if (!b.has(member)) {
      return false;
    }
  }
  return true;
}

/**
 * Returns the set from an earlier render while the members stay the same, so a set rebuilt on
 * every render does not change a memo or context that depends on it.
 */
export function useStableSet<T>(next: ReadonlySet<T>): ReadonlySet<T> {
  const stable = useRef(next);
  if (!hasSameMembers(stable.current, next)) {
    stable.current = next;
  }
  return stable.current;
}
