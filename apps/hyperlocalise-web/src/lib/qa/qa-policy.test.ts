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

import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";

import {
  applyEditorQaPolicy,
  applyQaPolicy,
  applyQaPolicyForLocale,
  DEFAULT_QA_POLICY,
  isQaCheckMustFix,
  qaCheckLevelForLocale,
  qaPolicyForAnyLocale,
  qaPolicyForLocale,
  resolveQaPolicy,
  type QaCheckPolicy,
} from "./qa-policy";
import type { TranslationQaCheck } from "./types";

const scanCheck = (
  checkType: TranslationQaCheck["checkType"],
  overrides: Partial<TranslationQaCheck> = {},
): TranslationQaCheck => ({
  checkType,
  severity: "error",
  category: "qa",
  message: `${checkType} failed`,
  relatedTokens: [],
  ...overrides,
});

const editorCheck = (
  overrides: Partial<ContentEditorFormatCheck> & Pick<ContentEditorFormatCheck, "id" | "label">,
): ContentEditorFormatCheck => ({
  status: "fail",
  message: "issue",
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

describe("applyEditorQaPolicy", () => {
  it("maps known editor check ids and remaps fail/warn from policy severity", () => {
    const policy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      not_localized: { enabled: true, severity: "warning" },
      length: { enabled: true, severity: "error" },
    };

    expect(
      applyEditorQaPolicy(
        [
          editorCheck({
            id: "qa-not-localized",
            label: "Translation",
            category: "qa",
            status: "fail",
          }),
          editorCheck({
            id: "length",
            label: "Length",
            category: "length",
            status: "warn",
          }),
        ],
        policy,
      ),
    ).toEqual([
      expect.objectContaining({
        id: "qa-not-localized",
        status: "warn",
      }),
      expect.objectContaining({
        id: "length",
        status: "fail",
      }),
    ]);
  });

  it("falls back to category when the check id is not in the qa-* map", () => {
    const policy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      spelling: { enabled: true, severity: "error" },
      glossary_violation: { enabled: false, severity: "warning" },
      placeholder_mismatch: { enabled: true, severity: "warning" },
      format: { enabled: false, severity: "error" },
    };

    expect(
      applyEditorQaPolicy(
        [
          editorCheck({
            id: "spelling-drive",
            label: "Spelling",
            category: "spelling",
            status: "warn",
          }),
          editorCheck({
            id: "glossary-missing-save",
            label: "Glossary",
            category: "glossary",
            status: "fail",
          }),
          editorCheck({
            id: "format-missing-token",
            label: "Placeholders",
            category: "placeholder",
            status: "fail",
          }),
          editorCheck({
            id: "format-html-tag-mismatch",
            label: "Format",
            category: "syntax",
            status: "fail",
          }),
        ],
        policy,
      ),
    ).toEqual([
      expect.objectContaining({ id: "spelling-drive", status: "fail" }),
      expect.objectContaining({ id: "format-missing-token", status: "warn" }),
    ]);
  });

  it("keeps pass checks for enabled types and leaves untyped qa rows untouched", () => {
    const policy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      length: { enabled: true, severity: "error" },
    };

    expect(
      applyEditorQaPolicy(
        [
          editorCheck({
            id: "length",
            label: "Length",
            category: "length",
            status: "pass",
            message: "Within limit",
          }),
          editorCheck({
            id: "custom-qa-row",
            label: "Custom",
            category: "qa",
            status: "fail",
            message: "Unhandled live row",
          }),
        ],
        policy,
      ),
    ).toEqual([
      expect.objectContaining({ id: "length", status: "pass" }),
      expect.objectContaining({ id: "custom-qa-row", status: "fail" }),
    ]);
  });

  it("maps qa-unreachable-plural-case so a stored error blocks save", () => {
    const warnPolicy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      unreachable_plural_case: { enabled: true, severity: "warning" },
    };
    const errorPolicy: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      unreachable_plural_case: { enabled: true, severity: "error" },
    };
    const liveCheck = editorCheck({
      id: "qa-unreachable-plural-case",
      label: "Plural cases",
      category: "qa",
      status: "warn",
      message: 'Locale vi never selects plural case "one".',
    });

    expect(applyEditorQaPolicy([liveCheck], warnPolicy)).toEqual([
      expect.objectContaining({ id: "qa-unreachable-plural-case", status: "warn" }),
    ]);
    expect(applyEditorQaPolicy([liveCheck], errorPolicy)).toEqual([
      expect.objectContaining({ id: "qa-unreachable-plural-case", status: "fail" }),
    ]);
    expect(
      applyEditorQaPolicy([liveCheck], {
        ...errorPolicy,
        unreachable_plural_case: { enabled: false, severity: "error" },
      }),
    ).toEqual([]);
  });
});

describe("applyEditorQaPolicy whitespace", () => {
  const whitespace = editorCheck({
    id: "format-whitespace-profile",
    label: "Whitespace",
    category: "syntax",
    status: "fail",
    message: "whitespace profile mismatch (leading whitespace differs from source)",
  });
  const brokenTag = editorCheck({
    id: "format-html-tag-mismatch",
    label: "Tags",
    category: "syntax",
    status: "fail",
    message: "html tag structure differs from source",
  });

  it("reads a whitespace difference as a warning and keeps format blocking", () => {
    expect(applyEditorQaPolicy([whitespace, brokenTag], DEFAULT_QA_POLICY)).toEqual([
      expect.objectContaining({ id: "format-whitespace-profile", status: "warn" }),
      expect.objectContaining({ id: "format-html-tag-mismatch", status: "fail" }),
    ]);
  });

  it("follows whitespace_mismatch, not format", () => {
    const formatMustFix: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      format: { enabled: true, severity: "error", dismissible: false },
    };
    expect(applyEditorQaPolicy([whitespace], formatMustFix)).toEqual([
      expect.objectContaining({ status: "warn" }),
    ]);
    expect(applyEditorQaPolicy([whitespace], formatMustFix)[0]).not.toHaveProperty("mustFix");

    const whitespaceMustFix: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      whitespace_mismatch: { enabled: true, severity: "error", dismissible: false },
    };
    expect(applyEditorQaPolicy([whitespace], whitespaceMustFix)).toEqual([
      expect.objectContaining({ status: "fail", mustFix: true }),
    ]);
    expect(
      applyEditorQaPolicy([whitespace], {
        ...DEFAULT_QA_POLICY,
        whitespace_mismatch: { enabled: false, severity: "warning" },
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

  it("flags failing editor checks from must-fix checks", () => {
    const checks: ContentEditorFormatCheck[] = [
      { id: "length", label: "Length", status: "warn", message: "Too long", category: "length" },
    ];
    expect(applyEditorQaPolicy(checks, qaPolicyForLocale(policy, "fr-FR"))).toEqual([
      { ...checks[0], status: "fail", mustFix: true },
    ]);
    expect(applyEditorQaPolicy(checks, qaPolicyForLocale(policy, "de-DE"))).toEqual([
      { ...checks[0], status: "warn" },
    ]);
  });

  it("reads custom checks as one type, and keeps the rules when it flattens a policy", () => {
    const rules = [{ id: "a", name: "A", kind: "forbidden" as const, pattern: "x" }];
    const policy = {
      ...DEFAULT_QA_POLICY,
      custom_check: { enabled: true, severity: "error" as const, rules },
    };
    expect(qaPolicyForLocale(policy, "fr-FR").custom_check.rules).toEqual(rules);
    const [check] = applyEditorQaPolicy(
      [{ id: "qa-custom-check:a", label: "A", status: "warn", message: "A: x", category: "qa" }],
      policy,
    );
    expect(check?.status).toBe("fail");
  });
});
