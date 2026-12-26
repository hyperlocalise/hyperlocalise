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

import { normalizeProviderLocaleProgress } from "./provider-locale-progress";

describe("normalizeProviderLocaleProgress", () => {
  it("maps Crowdin language progress onto project locales", () => {
    const rows = normalizeProviderLocaleProgress({
      targetLocales: ["vi-VN", "fr-FR"],
      readiness: {
        vi: {
          translationProgress: 14,
          approvalProgress: 0,
          words: { total: 34, translated: 5, approved: 0 },
          phrases: { total: 8, translated: 1, approved: 0 },
        },
      },
    });

    expect(rows).toEqual([
      {
        locale: "vi-VN",
        translationProgress: 14,
        approvalProgress: 0,
        words: { total: 34, translated: 5, approved: 0 },
        phrases: { total: 8, translated: 1, approved: 0 },
        lastActivityAt: null,
      },
      {
        locale: "fr-FR",
        translationProgress: 0,
        approvalProgress: 0,
        words: { total: 0, translated: 0, approved: 0 },
        phrases: { total: 0, translated: 0, approved: 0 },
        lastActivityAt: null,
      },
    ]);
  });

  it("maps Smartling completed and authorized string counts", () => {
    const rows = normalizeProviderLocaleProgress({
      targetLocales: ["fr-FR"],
      readiness: {
        "fr-FR": {
          completedStringCount: 8,
          authorizedStringCount: 12,
          totalStringCount: 32,
          lastCompleted: "2026-08-19T01:42:00.000Z",
        },
      },
    });

    expect(rows[0]).toMatchObject({
      locale: "fr-FR",
      translationProgress: 25,
      approvalProgress: 0,
      phrases: { total: 32, translated: 8, approved: 0 },
      lastActivityAt: "2026-08-19T01:42:00.000Z",
    });
  });

  it("adds Smartling completed and authorized strings when no total was stored", () => {
    const rows = normalizeProviderLocaleProgress({
      targetLocales: ["fr-FR", "de-DE"],
      readiness: {
        "fr-FR": { completedStringCount: 10, authorizedStringCount: 0 },
        "de-DE": { completedStringCount: 1, authorizedStringCount: 3 },
      },
    });

    expect(rows[0]).toMatchObject({
      translationProgress: 100,
      phrases: { total: 10, translated: 10, approved: 0 },
    });
    expect(rows[1]).toMatchObject({
      translationProgress: 25,
      phrases: { total: 4, translated: 1, approved: 0 },
    });
  });

  it("returns empty counts when readiness is missing", () => {
    expect(
      normalizeProviderLocaleProgress({
        targetLocales: ["de-DE"],
        readiness: null,
      }),
    ).toEqual([
      {
        locale: "de-DE",
        translationProgress: 0,
        approvalProgress: 0,
        words: { total: 0, translated: 0, approved: 0 },
        phrases: { total: 0, translated: 0, approved: 0 },
        lastActivityAt: null,
      },
    ]);
  });

  it("lists only configured locales and never borrows a sibling region's progress", () => {
    const rows = normalizeProviderLocaleProgress({
      targetLocales: ["pt-BR"],
      readiness: {
        "pt-PT": {
          translationProgress: 90,
          approvalProgress: 50,
          words: { total: 10, translated: 9, approved: 5 },
          phrases: { total: 4, translated: 3, approved: 2 },
        },
        "it-IT": {
          translationProgress: 100,
          approvalProgress: 100,
          words: { total: 10, translated: 10, approved: 10 },
          phrases: { total: 4, translated: 4, approved: 4 },
        },
      },
    });

    expect(rows).toEqual([
      {
        locale: "pt-BR",
        translationProgress: 0,
        approvalProgress: 0,
        words: { total: 0, translated: 0, approved: 0 },
        phrases: { total: 0, translated: 0, approved: 0 },
        lastActivityAt: null,
      },
    ]);
  });
});
