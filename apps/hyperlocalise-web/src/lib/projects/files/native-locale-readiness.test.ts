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
  buildNativeFileLocaleReadiness,
  fileNeedsAttentionFromReadiness,
  nativeFileLocaleReadinessFromCounts,
} from "./native-locale-readiness";

describe("native-locale-readiness", () => {
  it("derives readiness from translated and approved string counts", () => {
    expect(nativeFileLocaleReadinessFromCounts(undefined)).toBe("missing");
    expect(nativeFileLocaleReadinessFromCounts({ total: 0, translated: 0, approved: 0 })).toBe(
      "missing",
    );
    expect(nativeFileLocaleReadinessFromCounts({ total: 4, translated: 0, approved: 0 })).toBe(
      "missing",
    );
    expect(nativeFileLocaleReadinessFromCounts({ total: 4, translated: 3, approved: 3 })).toBe(
      "in_progress",
    );
    expect(nativeFileLocaleReadinessFromCounts({ total: 4, translated: 4, approved: 3 })).toBe(
      "needs_review",
    );
    expect(nativeFileLocaleReadinessFromCounts({ total: 4, translated: 4, approved: 4 })).toBe(
      "ready",
    );
  });

  it("builds readiness for every target locale, marking locales with no strings missing", () => {
    const readiness = buildNativeFileLocaleReadiness({
      targetLocales: ["fr-FR", "de-DE", "ja-JP"],
      total: 2,
      countsByLocale: new Map([
        ["fr-FR", { translated: 2, approved: 2 }],
        ["de-DE", { translated: 2, approved: 0 }],
        ["it-IT", { translated: 2, approved: 2 }],
      ]),
    });

    expect(readiness).toEqual({
      "fr-FR": "ready",
      "de-DE": "needs_review",
      "ja-JP": "missing",
    });
    expect(fileNeedsAttentionFromReadiness(readiness)).toBe(true);
  });
});
