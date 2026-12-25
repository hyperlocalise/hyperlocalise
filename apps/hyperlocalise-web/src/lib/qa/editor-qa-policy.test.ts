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
import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";

import { applyEditorQaPolicy } from "./editor-qa-policy";

const editorCheck = (
  overrides: Partial<ContentEditorFormatCheck> & Pick<ContentEditorFormatCheck, "id" | "label">,
): ContentEditorFormatCheck => ({
  status: "fail",
  message: "issue",
  ...overrides,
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

describe("applyEditorQaPolicy must fix and custom checks", () => {
  it("flags failing editor checks from must-fix checks", () => {
    const mustFixLength: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      length: { enabled: true, severity: "error", dismissible: false },
    };
    const warnLength: QaCheckPolicy = {
      ...DEFAULT_QA_POLICY,
      length: { enabled: true, severity: "warning", dismissible: false },
    };
    const checks: ContentEditorFormatCheck[] = [
      { id: "length", label: "Length", status: "warn", message: "Too long", category: "length" },
    ];
    expect(applyEditorQaPolicy(checks, mustFixLength)).toEqual([
      { ...checks[0], status: "fail", mustFix: true },
    ]);
    expect(applyEditorQaPolicy(checks, warnLength)).toEqual([{ ...checks[0], status: "warn" }]);
  });

  it("reads custom checks as one type", () => {
    const rules = [{ id: "a", name: "A", kind: "forbidden" as const, pattern: "x" }];
    const [check] = applyEditorQaPolicy(
      [{ id: "qa-custom-check:a", label: "A", status: "warn", message: "A: x", category: "qa" }],
      { ...DEFAULT_QA_POLICY, custom_check: { enabled: true, severity: "error", rules } },
    );
    expect(check?.status).toBe("fail");
  });
});
