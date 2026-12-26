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
import { describe, expect, it } from "vite-plus/test";

import { FIRST_STRINGS_STEPS, FirstStringsStore } from "./first-strings-store";

function createMemory(seen: string[] = []) {
  const marks = new Set(seen);
  return {
    marks,
    hasSeen: (mark: string) => marks.has(mark),
    markSeen: (mark: string) => void marks.add(mark),
  };
}

describe("FirstStringsStore", () => {
  it("opens for someone new and ticks what they do", () => {
    const store = new FirstStringsStore(createMemory());
    store.start(FIRST_STRINGS_STEPS, { isNew: true });
    expect(store.isOpen).toBe(true);

    store.complete("draft");
    store.complete("draft");
    expect(store.doneSteps).toEqual(["draft"]);
  });

  it("stays closed, and remembers nothing, for people who used the editor before", () => {
    const memory = createMemory();
    const store = new FirstStringsStore(memory);
    store.start(FIRST_STRINGS_STEPS, { isNew: false });
    store.complete("draft");
    expect(store.isOpen).toBe(false);
    expect(memory.marks.size).toBe(0);
  });

  it("comes back on the next visit until it is finished or hidden", () => {
    const memory = createMemory();
    new FirstStringsStore(memory).start(FIRST_STRINGS_STEPS, { isNew: true });

    const second = new FirstStringsStore(memory);
    second.start(["draft"], { isNew: false });
    expect(second.isOpen).toBe(true);
    second.complete("draft");
    // The last tick stays in sight for the rest of the visit.
    expect(second.isOpen).toBe(true);

    const third = new FirstStringsStore(memory);
    third.start(["draft"], { isNew: false });
    expect(third.isOpen).toBe(false);
    third.start(FIRST_STRINGS_STEPS, { isNew: false });
    expect(third.isOpen).toBe(true);
    third.hide();

    const fourth = new FirstStringsStore(memory);
    fourth.start(FIRST_STRINGS_STEPS, { isNew: false });
    expect(fourth.isOpen).toBe(false);
  });
});
