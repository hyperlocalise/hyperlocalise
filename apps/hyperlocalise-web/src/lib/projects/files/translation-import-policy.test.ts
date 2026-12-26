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

import { buildProjectGrantScope } from "@/lib/projects/access/project-grant-policy";

import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
} from "./translation-import-policy";

describe("canApproveImportedTranslations", () => {
  it("needs an approving role", () => {
    for (const role of ["admin", "localization_manager", "reviewer"] as const) {
      expect(canApproveImportedTranslations({ role, access: { kind: "full" }, locale: "fr" })).toBe(
        true,
      );
    }
    for (const role of ["translator", "developer", "member"] as const) {
      expect(canApproveImportedTranslations({ role, access: { kind: "full" }, locale: "fr" })).toBe(
        false,
      );
    }
  });

  it("holds someone here through grants to an approve grant on the language", () => {
    const scope = buildProjectGrantScope("reviewer", [{ role: "reviewer", locales: ["fr"] }]);
    const access = { kind: "grant" as const, scope };
    expect(canApproveImportedTranslations({ role: "reviewer", access, locale: "fr" })).toBe(true);
    expect(canApproveImportedTranslations({ role: "reviewer", access, locale: "de" })).toBe(false);
  });
});

describe("effectiveTranslationImportStatus", () => {
  it("puts changed rows in review by default", () => {
    expect(effectiveTranslationImportStatus(undefined, true)).toBe("needs_review");
  });

  it("keeps an approving choice only for someone who may approve", () => {
    expect(effectiveTranslationImportStatus("approved", true)).toBe("approved");
    expect(effectiveTranslationImportStatus("approved", false)).toBe("needs_review");
    expect(effectiveTranslationImportStatus("approve_changed", false)).toBe("needs_review");
  });
});
