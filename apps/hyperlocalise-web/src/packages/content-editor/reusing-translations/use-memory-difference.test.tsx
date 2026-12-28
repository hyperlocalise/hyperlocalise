// @vitest-environment happy-dom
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
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { MEMORY_DIFFERENCE_DELAY_MS, useMemoryDifference } from "./use-memory-difference";

const matches = [
  {
    id: "tm",
    sourceText: "Go to checkout",
    targetText: "Passer la commande",
    matchPercent: 100,
    matchKind: "exact" as const,
  },
];

const render = (first: string) => {
  const hook = renderHook(
    ({ text, scope }) =>
      useMemoryDifference({
        matches,
        translation: { text, sourceText: "Go to checkout", targetLocale: "fr-FR" },
        scope,
      }),
    { initialProps: { text: first, scope: "one" } },
  );
  return {
    show: (text: string, scope = "one") => hook.rerender({ text, scope }),
    isMarked: () => hook.result.current.has("tm"),
  };
};

const pause = () =>
  act(() => {
    vi.advanceTimersByTime(MEMORY_DIFFERENCE_DELAY_MS);
  });

describe("useMemoryDifference", () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it("marks a saved translation as soon as the string opens", () => {
    const { show, isMarked } = render("Payer");
    expect(isMarked()).toBe(true);
    show("Passer la commande", "two");
    expect(isMarked()).toBe(false);
    show("Payer", "three");
    expect(isMarked()).toBe(true);
  });

  it("waits until the person stops typing", () => {
    const { show, isMarked } = render("");
    show("Pas");
    expect(isMarked()).toBe(false);
    show("Passer la commande");
    pause();
    expect(isMarked()).toBe(false);
    show("Passer la commande ici");
    expect(isMarked()).toBe(false);
    pause();
    expect(isMarked()).toBe(true);
  });

  it("goes away at once when the text agrees with the match", () => {
    const { show, isMarked } = render("Payer");
    show("Passer la commande");
    expect(isMarked()).toBe(false);
  });
});
