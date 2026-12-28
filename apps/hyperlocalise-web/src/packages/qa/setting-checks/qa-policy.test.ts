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
  applyQaPolicy,
  applyQaPolicyForLocale,
  DEFAULT_QA_POLICY,
  isQaCheckMustFix,
  mayRunAiProofreading,
  qaCheckLevelForLocale,
  qaPolicyForAnyLocale,
  qaPolicyForLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "./qa-policy";
import type { TranslationQaCheckType, TranslationQaSeverity } from "./qa-check";

type ScanCheck = {
  checkType: TranslationQaCheckType;
  severity: TranslationQaSeverity;
  category: string;
  message: string;
  relatedTokens: string[];
};

const scanCheck = (
  checkType: TranslationQaCheckType,
  overrides: Partial<ScanCheck> = {},
): ScanCheck => ({
  checkType,
  severity: "error",
  category: "qa",
  message: `${checkType} failed`,
  relatedTokens: [],
  ...overrides,
});

describe("resolveQaPolicy", () => {
  it("fills missing checks from the default policy", () => {
    expect(resolveQaPolicy(null).unreachable_plural_case).toEqual({
      enabled: true,
      severity: "warning",
    });
    expect(
      resolveQaPolicy({
        unreachable_plural_case: { enabled: true, severity: "error" },
      }).unreachable_plural_case,
    ).toEqual({ enabled: true, severity: "error" });
    expect(resolveQaPolicy({}).length).toEqual(DEFAULT_QA_POLICY.length);
  });

  it("makes the character limit must fix by default, keeping an explicit choice", () => {
    expect(isQaCheckMustFix(resolveQaPolicy(null).length, "fr-FR")).toBe(true);
    // A policy saved before the limit was must fix by default has no dismissible for it.
    const saved = resolveQaPolicy({ length: { enabled: true, severity: "error" } });
    expect(saved.length).toEqual({ enabled: true, severity: "error", dismissible: false });
    const allowed = resolveQaPolicy({
      length: { enabled: true, severity: "error", dismissible: true },
    });
    expect(isQaCheckMustFix(allowed.length, "fr-FR")).toBe(false);
    // Other checks keep a missing dismissible as dismissible.
    const placeholders = resolveQaPolicy({
      placeholder_mismatch: { enabled: true, severity: "error" },
    });
    expect(isQaCheckMustFix(placeholders.placeholder_mismatch, "fr-FR")).toBe(false);
  });

  it("warns on whitespace and ending punctuation by default, and keeps format blocking", () => {
    const policy = resolveQaPolicy(null);
    expect(policy.whitespace_mismatch).toEqual({ enabled: true, severity: "warning" });
    expect(policy.punctuation_mismatch).toEqual({ enabled: true, severity: "warning" });
    expect(policy.format).toEqual({ enabled: true, severity: "error" });
  });

  it("carries a saved format setting over to whitespace, as a warning", () => {
    // Saved before whitespace had its own check, with format must fix.
    const mustFix = resolveQaPolicy({
      format: { enabled: true, severity: "error", dismissible: false },
    });
    expect(mustFix.whitespace_mismatch).toEqual({ enabled: true, severity: "warning" });
    expect(isQaCheckMustFix(mustFix.whitespace_mismatch, "fr")).toBe(false);

    // Format off, with one locale back on.
    expect(
      resolveQaPolicy({
        format: {
          enabled: false,
          severity: "error",
          locales: { fr: { enabled: true, severity: "error" } },
        },
      }).whitespace_mismatch,
    ).toEqual({
      enabled: false,
      severity: "warning",
      locales: { fr: { enabled: true, severity: "warning" } },
    });

    // A saved whitespace setting wins.
    expect(
      resolveQaPolicy({
        format: { enabled: false, severity: "error" },
        whitespace_mismatch: { enabled: true, severity: "error" },
      }).whitespace_mismatch,
    ).toEqual({ enabled: true, severity: "error" });
  });
});

describe("applyQaPolicy", () => {
  it("drops disabled checks and remaps severity from the policy", () => {
    const policy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      not_localized: { enabled: true, severity: "warning" },
      same_as_source: { enabled: false, severity: "warning" },
    };

    expect(
      applyQaPolicy(
        [
          scanCheck("not_localized", { severity: "error" }),
          scanCheck("same_as_source", { severity: "warning" }),
        ],
        policy,
      ),
    ).toEqual([
      expect.objectContaining({
        checkType: "not_localized",
        severity: "warning",
      }),
    ]);
  });

  it("keeps every default-enabled check when the default policy is used", () => {
    const checks = [scanCheck("length"), scanCheck("numbers_mismatch", { severity: "warning" })];

    expect(applyQaPolicy(checks, DEFAULT_QA_POLICY)).toEqual([
      expect.objectContaining({ checkType: "length", severity: "error" }),
    ]);
  });

  it("escalates unreachable plural findings when the project stores them as errors", () => {
    const policy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      unreachable_plural_case: { enabled: true, severity: "error" },
    };

    expect(
      applyQaPolicy([scanCheck("unreachable_plural_case", { severity: "warning" })], policy),
    ).toEqual([
      expect.objectContaining({
        checkType: "unreachable_plural_case",
        severity: "error",
      }),
    ]);
    expect(
      applyQaPolicy([scanCheck("unreachable_plural_case")], {
        ...policy,
        unreachable_plural_case: { enabled: false, severity: "error" },
      }),
    ).toEqual([]);
  });
});

describe("per-locale levels and must fix", () => {
  const policy: QaCheckPolicy = {
    ...DEFAULT_QA_POLICY,
    character_case_mismatch: {
      enabled: true,
      severity: "warning",
      locales: { "ja-jp": { enabled: false, severity: "warning" } },
    },
    length: {
      enabled: true,
      severity: "error",
      dismissible: false,
      locales: { "de-de": { enabled: true, severity: "warning" } },
    },
  };

  it("reads a locale's own level, matching locale spellings", () => {
    expect(qaCheckLevelForLocale(policy.character_case_mismatch, "ja_JP")).toEqual({
      enabled: false,
      severity: "warning",
    });
    expect(qaCheckLevelForLocale(policy.character_case_mismatch, "fr-FR")).toEqual({
      enabled: true,
      severity: "warning",
    });
  });

  it("flattens the policy for one locale", () => {
    const japanese = qaPolicyForLocale(policy, "ja-JP");
    expect(japanese.character_case_mismatch).toEqual({ enabled: false, severity: "warning" });
    expect(japanese.length).toEqual({ enabled: true, severity: "error", dismissible: false });
  });

  it("runs a check any locale has on", () => {
    const any = qaPolicyForAnyLocale({
      ...policy,
      numbers_mismatch: {
        enabled: false,
        severity: "warning",
        locales: { "fr-fr": { enabled: true, severity: "error" } },
      },
    });
    expect(any.numbers_mismatch).toEqual({ enabled: true, severity: "error" });
    expect(any.character_case_mismatch.enabled).toBe(true);
  });

  it("drops or re-levels scan findings per locale", () => {
    const findings = [
      { checkType: "character_case_mismatch", severity: "warning", targetLocale: "ja-JP" },
      { checkType: "character_case_mismatch", severity: "warning", targetLocale: "fr-FR" },
      { checkType: "length", severity: "error", targetLocale: "de-DE" },
    ];
    expect(applyQaPolicyForLocale(findings, policy, (finding) => finding.targetLocale)).toEqual([
      { checkType: "character_case_mismatch", severity: "warning", targetLocale: "fr-FR" },
      { checkType: "length", severity: "warning", targetLocale: "de-DE" },
    ]);
  });

  it("marks a check must fix only where it blocks and cannot be dismissed", () => {
    expect(isQaCheckMustFix(policy.length, "fr-FR")).toBe(true);
    expect(isQaCheckMustFix(policy.length, "de-DE")).toBe(false);
    expect(isQaCheckMustFix({ enabled: true, severity: "error" }, "fr-FR")).toBe(false);
  });

  it("keeps the rules of custom checks when it flattens a policy", () => {
    const rules = [{ id: "a", name: "A", kind: "forbidden" as const, pattern: "x" }];
    const policy = {
      ...DEFAULT_QA_POLICY,
      custom_check: { enabled: true, severity: "error" as const, rules },
    };
    expect(qaPolicyForLocale(policy, "fr-FR").custom_check.rules).toEqual(rules);
  });
});

describe("AI spelling", () => {
  it("is off until a project turns it on, and stays with the check in every view of the policy", () => {
    expect(DEFAULT_QA_POLICY.spelling.ai).toBe(false);
    const policy = resolveQaPolicy({ spelling: { enabled: true, severity: "warning", ai: true } });
    expect(qaPolicyForLocale(policy, "ja-JP").spelling.ai).toBe(true);
    expect(mayRunAiProofreading(qaPolicyForAnyLocale(policy))).toBe(true);
    expect(mayRunAiProofreading(qaPolicyForAnyLocale(DEFAULT_QA_POLICY))).toBe(false);
  });
});
