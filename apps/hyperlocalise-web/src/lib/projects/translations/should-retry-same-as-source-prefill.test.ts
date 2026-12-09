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
  isSameAsSourceMemoryPrefill,
  memoryPrefilledKeys,
  mergeTranslationPrefills,
  shouldRetrySameAsSourcePrefill,
} from "./should-retry-same-as-source-prefill";

describe("isSameAsSourceMemoryPrefill", () => {
  it("skips multi-word source copies left in translation memory", () => {
    expect(
      isSameAsSourceMemoryPrefill({
        sourceText: "Enable workspace knowledge",
        targetText: "Enable workspace knowledge",
      }),
    ).toBe(true);
  });

  it("keeps single-word copies that are often intentional", () => {
    expect(
      isSameAsSourceMemoryPrefill({
        sourceText: "Hyperlocalise",
        targetText: "Hyperlocalise",
      }),
    ).toBe(false);
  });

  it("keeps real translations", () => {
    expect(
      isSameAsSourceMemoryPrefill({
        sourceText: "Enable workspace knowledge",
        targetText: "Activer les connaissances",
      }),
    ).toBe(false);
  });
});

describe("shouldRetrySameAsSourcePrefill", () => {
  it("retries needs-review copies of multi-word source text", () => {
    expect(
      shouldRetrySameAsSourcePrefill({
        sourceText: "Enable workspace knowledge for this organization.",
        targetText: "Enable workspace knowledge for this organization.",
        status: "needs_review",
      }),
    ).toBe(true);
  });

  it("keeps single-word needs-review copies", () => {
    expect(
      shouldRetrySameAsSourcePrefill({
        sourceText: "Hyperlocalise",
        targetText: "Hyperlocalise",
        status: "needs_review",
      }),
    ).toBe(false);
  });

  it("keeps approved copies even when the source has multiple words", () => {
    expect(
      shouldRetrySameAsSourcePrefill({
        sourceText: "View automations",
        targetText: "View automations",
        status: "approved",
      }),
    ).toBe(false);
  });

  it("keeps draft copies even when the source has multiple words", () => {
    expect(
      shouldRetrySameAsSourcePrefill({
        sourceText: "View automations",
        targetText: "View automations",
        status: "draft",
      }),
    ).toBe(false);
  });

  it("keeps needs-review rows that already differ from the source", () => {
    expect(
      shouldRetrySameAsSourcePrefill({
        sourceText: "View automations",
        targetText: "Xem tự động hóa",
        status: "needs_review",
      }),
    ).toBe(false);
  });

  it("trims whitespace before comparing text and counting words", () => {
    expect(
      shouldRetrySameAsSourcePrefill({
        sourceText: "  View automations  ",
        targetText: "View automations",
        status: "needs_review",
      }),
    ).toBe(true);
  });
});

describe("mergeTranslationPrefills", () => {
  it("lets project translations override matching TM values", () => {
    expect(
      mergeTranslationPrefills({
        tmPrefilled: {
          greeting: "Bonjour",
          farewell: "Au revoir",
        },
        projectPrefilled: {
          greeting: "Salut",
          farewell: "Au revoir",
        },
      }),
    ).toEqual({
      greeting: "Salut",
      farewell: "Au revoir",
    });
  });

  it("reuses TM for untranslated keys while project translations win on overlap", () => {
    expect(
      mergeTranslationPrefills({
        tmPrefilled: {
          workspace_knowledge: "Activer les connaissances",
          brand: "Hyperlocalise",
        },
        projectPrefilled: {
          brand: "Hyperlocalise",
        },
      }),
    ).toEqual({
      workspace_knowledge: "Activer les connaissances",
      brand: "Hyperlocalise",
    });
  });

  it("fills a same-as-source retry key from the memory instead of the project's copy", () => {
    expect(
      mergeTranslationPrefills({
        tmPrefilled: {
          workspace_knowledge: "Activer les connaissances",
        },
        projectPrefilled: {
          workspace_knowledge: "Enable workspace knowledge",
          brand: "Hyperlocalise",
        },
        retryKeys: ["workspace_knowledge"],
      }),
    ).toEqual({
      workspace_knowledge: "Activer les connaissances",
      brand: "Hyperlocalise",
    });
  });

  it("drops a retry key's project copy when the memory has nothing for it", () => {
    expect(
      mergeTranslationPrefills({
        tmPrefilled: {},
        projectPrefilled: {
          workspace_knowledge: "Enable workspace knowledge",
          brand: "Hyperlocalise",
        },
        retryKeys: ["workspace_knowledge"],
      }),
    ).toEqual({
      brand: "Hyperlocalise",
    });
  });
});

describe("memoryPrefilledKeys", () => {
  it("counts only keys whose prefill is the memory's text", () => {
    expect(
      memoryPrefilledKeys({
        tmPrefilled: { greeting: "Bonjour", farewell: "Au revoir", retry: "Réessayer" },
        merged: { greeting: "Salut", farewell: "Au revoir", other: "Autre" },
      }),
    ).toEqual(["farewell"]);
  });
});
