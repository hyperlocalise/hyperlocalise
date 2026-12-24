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

import {
  bestInlineTmMatch,
  inferTmMatchKind,
  requiresLowMatchConfirmation,
  tmMatchBand,
} from "./tm-match-quality";

describe("inferTmMatchKind", () => {
  it("classifies below-100 scores as fuzzy", () => {
    expect(inferTmMatchKind(85, "Hello", "Hello")).toBe("fuzzy");
  });

  it("classifies identical source at 100% as exact", () => {
    expect(inferTmMatchKind(100, "Hello world", "Hello world")).toBe("exact");
  });

  it("classifies an in-context match (101%) as context", () => {
    expect(inferTmMatchKind(101, "Close", "Close")).toBe("context");
  });

  it("does not call a 100% score with a different source exact or in context", () => {
    expect(inferTmMatchKind(100, "Hello", "Hello world")).toBe("fuzzy");
  });
});

describe("requiresLowMatchConfirmation", () => {
  it("requires confirmation below 70%", () => {
    expect(requiresLowMatchConfirmation(69)).toBe(true);
    expect(requiresLowMatchConfirmation(70)).toBe(false);
  });
});

describe("tmMatchBand", () => {
  it("bands matches at 100, 85–99 and below 85", () => {
    expect(tmMatchBand(100)).toBe("full");
    expect(tmMatchBand(99)).toBe("high");
    expect(tmMatchBand(85)).toBe("high");
    expect(tmMatchBand(84)).toBe("low");
  });
});

describe("bestInlineTmMatch", () => {
  it("offers a 100% or context match and never a fuzzy one", () => {
    expect(bestInlineTmMatch([{ matchPercent: 100 }])).toEqual({ matchPercent: 100 });
    expect(bestInlineTmMatch([{ matchPercent: 100, matchKind: "context" as const }])).toBeDefined();
    expect(bestInlineTmMatch([{ matchPercent: 92, matchKind: "fuzzy" as const }])).toBeUndefined();
    expect(bestInlineTmMatch([{ matchPercent: 92 }])).toBeUndefined();
    expect(bestInlineTmMatch([])).toBeUndefined();
    expect(bestInlineTmMatch(undefined)).toBeUndefined();
  });

  it("leaves out a match borrowed from another language", () => {
    expect(bestInlineTmMatch([{ matchPercent: 100, matchLocale: "fr-FR" }])).toBeUndefined();
  });

  it("leaves out a match the Details panel would ask to confirm", () => {
    expect(
      bestInlineTmMatch([{ matchPercent: 60, matchKind: "context" as const }]),
    ).toBeUndefined();
    expect(bestInlineTmMatch([{ matchPercent: 80, matchKind: "context" as const }])).toBeDefined();
  });
});
