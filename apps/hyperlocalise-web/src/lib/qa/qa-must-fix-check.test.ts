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
import { describe, expect, it, vi } from "vite-plus/test";

import { findMustFixViolations, serverMustFixCheckTypes } from "./qa-must-fix-check";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

const row = {
  sourceText: "Hello {name}",
  targetText: "Bonjour",
  sourcePath: "locales/en.json",
};

describe("serverMustFixCheckTypes", () => {
  it("has only the character limit for the default policy", () => {
    expect(serverMustFixCheckTypes(DEFAULT_QA_POLICY, "fr-FR")).toEqual(new Set(["length"]));
    expect(serverMustFixCheckTypes(null, "fr-FR")).toEqual(new Set(["length"]));
  });

  it("reads a saved character limit rule without dismissible as must fix", () => {
    // Every policy saved before the limit was must fix by default stores it like this.
    const saved = { ...DEFAULT_QA_POLICY, length: { enabled: true, severity: "error" as const } };
    expect(serverMustFixCheckTypes(saved, "fr-FR")).toEqual(new Set(["length"]));
    for (const length of [
      { enabled: true, severity: "error" as const, dismissible: true },
      { enabled: true, severity: "warning" as const },
      { enabled: false, severity: "error" as const },
    ]) {
      expect(serverMustFixCheckTypes({ ...DEFAULT_QA_POLICY, length }, "fr-FR").size).toBe(0);
    }
  });

  it("keeps blocking, non-dismissible checks the server can run, per locale", () => {
    const policy = {
      ...DEFAULT_QA_POLICY,
      placeholder_mismatch: { enabled: true, severity: "error" as const, dismissible: false },
      same_as_source: {
        enabled: true,
        severity: "warning" as const,
        dismissible: false,
        locales: { "de-de": { enabled: true, severity: "error" as const } },
      },
      spelling: { enabled: true, severity: "error" as const, dismissible: false },
    };
    expect([...serverMustFixCheckTypes(policy, "fr-FR")].sort()).toEqual([
      "length",
      "placeholder_mismatch",
    ]);
    expect([...serverMustFixCheckTypes(policy, "de_DE")].sort()).toEqual([
      "length",
      "placeholder_mismatch",
      "same_as_source",
    ]);
  });
});

describe("findMustFixViolations", () => {
  it("returns the rows failing a must-fix check and asks for the must-fix QA modes", async () => {
    const validate = vi.fn(async (body: { targetText: string }) => ({
      checks:
        body.targetText === "Bonjour"
          ? [
              { id: "icu-syntax", category: "format", status: "fail", message: "bad | detail" },
              { id: "placeholder-missing", category: "placeholder", status: "fail", message: "x" },
            ]
          : [],
    }));
    const violations = await findMustFixViolations(
      {
        mustFixTypes: new Set(["placeholder_mismatch", "same_as_source"]),
        targetLocale: "fr-FR",
        rows: [row, { ...row, targetText: "Bonjour {name}" }, { ...row, targetText: "  " }],
      },
      validate,
    );

    expect([...violations]).toEqual([[0, { checkType: "placeholder_mismatch", message: "x" }]]);
    // Empty text is not checked.
    expect(validate).toHaveBeenCalledTimes(2);
    expect(validate.mock.calls[0]![0]).toMatchObject({
      modes: ["same_as_source"],
      targetLocale: "fr-FR",
    });
  });

  it("sends the project's own rules only when they are must fix", async () => {
    const rule = { id: "cheap", name: "No cheap", kind: "forbidden" as const, pattern: "pas cher" };
    const custom = { enabled: true, severity: "error" as const, dismissible: false };
    expect(
      serverMustFixCheckTypes({ ...DEFAULT_QA_POLICY, custom_check: custom }, "fr-FR"),
    ).not.toContain("custom_check");
    expect(
      serverMustFixCheckTypes(
        { ...DEFAULT_QA_POLICY, custom_check: { ...custom, rules: [rule] } },
        "fr-FR",
      ),
    ).toContain("custom_check");

    const validate = vi.fn(async (_body: { customChecks?: readonly unknown[] }) => ({
      checks: [
        { id: "qa-custom-check:cheap", category: "qa", status: "warn", message: "No cheap: x" },
      ],
    }));
    const find = (type: string) =>
      findMustFixViolations(
        {
          mustFixTypes: new Set([type]),
          customChecks: [rule],
          targetLocale: "fr-FR",
          rows: [row],
        },
        validate,
      );
    expect((await find("custom_check")).get(0)).toEqual({
      checkType: "custom_check",
      message: "No cheap: x",
    });
    expect(validate.mock.calls[0]![0].customChecks).toEqual([rule]);
    expect((await find("same_as_source")).size).toBe(0);
    expect(validate.mock.calls[1]![0]).not.toHaveProperty("customChecks");
  });

  it("maps go-svc check ids to policy check types", async () => {
    const validate = vi.fn(async () => ({
      checks: [{ id: "length", category: "length", status: "fail", message: "too long" }],
    }));
    const violations = await findMustFixViolations(
      {
        mustFixTypes: new Set(["length"]),
        targetLocale: "fr-FR",
        rows: [{ ...row, maxLength: 4 }],
      },
      validate,
    );
    expect(violations.get(0)).toEqual({ checkType: "length", message: "too long" });
  });

  it("does not ask go-svc about strings without a limit when only the limit is must fix", async () => {
    const validate = vi.fn(async (_body: { maxLength?: number }) => ({ checks: [] as unknown[] }));
    await findMustFixViolations(
      {
        mustFixTypes: new Set(["length"]),
        targetLocale: "fr-FR",
        rows: [row, { ...row, maxLength: 0 }, { ...row, maxLength: 12 }],
      },
      validate,
    );
    expect(validate).toHaveBeenCalledTimes(1);
    expect(validate.mock.calls[0]![0]).toMatchObject({ maxLength: 12 });
  });

  it("maps a whitespace difference to whitespace_mismatch, not format", async () => {
    const validate = vi.fn(async () => ({
      checks: [
        {
          id: "format-whitespace-profile",
          category: "syntax",
          status: "fail",
          message: "whitespace profile mismatch",
        },
      ],
    }));
    const formatOnly = await findMustFixViolations(
      { mustFixTypes: new Set(["format"]), targetLocale: "fr-FR", rows: [row] },
      validate,
    );
    expect(formatOnly.size).toBe(0);
    const whitespace = await findMustFixViolations(
      { mustFixTypes: new Set(["whitespace_mismatch"]), targetLocale: "fr-FR", rows: [row] },
      validate,
    );
    expect(whitespace.get(0)).toEqual({
      checkType: "whitespace_mismatch",
      message: "whitespace profile mismatch",
    });
    expect(
      serverMustFixCheckTypes(
        { whitespace_mismatch: { enabled: true, severity: "error", dismissible: false } },
        "fr-FR",
      ),
    ).toEqual(new Set(["length", "whitespace_mismatch"]));
  });

  it("throws when go-svc fails rather than passing the row", async () => {
    await expect(
      findMustFixViolations(
        { mustFixTypes: new Set(["format"]), targetLocale: "fr-FR", rows: [row] },
        async () => {
          throw new Error("unavailable");
        },
      ),
    ).rejects.toThrow("unavailable");
  });

  it("calls nothing without must-fix checks", async () => {
    const validate = vi.fn();
    await findMustFixViolations(
      { mustFixTypes: new Set(), targetLocale: "fr-FR", rows: [row] },
      validate,
    );
    expect(validate).not.toHaveBeenCalled();
  });
});
