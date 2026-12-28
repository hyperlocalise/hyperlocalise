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

import { DEFAULT_QA_POLICY, type QaCheckSetting } from "@/packages/qa/setting-checks/qa-policy";

import { uneditedMatchFormatCheck } from "./content-editor-unedited-match";

const check = (setting: QaCheckSetting, savedOrigin?: "machine" | "memory") =>
  uneditedMatchFormatCheck({
    segment: { key: "files.delete", sourceText: "Delete these files", targetLocale: "fr-FR" },
    value: "Supprimer le fichier",
    matches: [
      {
        id: "close",
        sourceText: "Delete this file",
        targetText: "Supprimer le fichier",
        matchPercent: 82,
      },
    ],
    savedOrigin,
    policy: { ...DEFAULT_QA_POLICY, unedited_match: setting },
  });

describe("uneditedMatchFormatCheck", () => {
  it("is a row at the project's level for the language", () => {
    expect(check({ enabled: true, severity: "warning" })).toMatchObject({
      id: "qa-unedited-match",
      label: "Unedited memory match",
      status: "warn",
      message: expect.stringContaining("“Delete this file” (82%)"),
    });
    expect(check({ enabled: true, severity: "error", dismissible: false })).toMatchObject({
      status: "fail",
      mustFix: true,
    });
    const offInFrench = { "fr-fr": { enabled: false, severity: "warning" as const } };
    expect(check({ enabled: true, severity: "error", locales: offInFrench })).toBeNull();
    expect(check(DEFAULT_QA_POLICY.unedited_match)).toBeNull();
  });

  it("leaves AI's own text alone, but not text that a job took from the memory", () => {
    const on = { enabled: true, severity: "warning" } as const;
    expect(check(on, "machine")).toBeNull();
    expect(check(on, "memory")).not.toBeNull();
  });
});
