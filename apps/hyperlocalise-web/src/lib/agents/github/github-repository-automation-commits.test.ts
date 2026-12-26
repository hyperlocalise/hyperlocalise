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
  buildCommitRangeLogArgs,
  buildCommitScopedDiffArgs,
  buildCommitScopedNameStatusDiffArgs,
  buildCommitScopedPatchArgs,
  classifyHlCheckReport,
  isZeroCommitSha,
  parseCommitLogLines,
  parseNameOnlyDiffPaths,
  parseNameStatusDiffPathsForUpload,
  shouldSkipCommitForPaths,
  shouldSkipCommitForSourcePaths,
} from "./github-repository-automation-commits";

describe("github repository automation commits", () => {
  it("detects zero commit shas", () => {
    expect(isZeroCommitSha("0000000000000000000000000000000000000000")).toBe(true);
    expect(isZeroCommitSha("abc123")).toBe(false);
    expect(isZeroCommitSha(null)).toBe(true);
  });

  it("parses commit log lines", () => {
    expect(parseCommitLogLines("aaa111\tparent111\nbbb222\tparent222\n")).toEqual([
      { sha: "aaa111", parentSha: "parent111" },
      { sha: "bbb222", parentSha: "parent222" },
    ]);
  });

  it("builds commit range log args for first push and ranges", () => {
    expect(
      buildCommitRangeLogArgs({
        commitBefore: "0000000000000000000000000000000000000000",
        commitAfter: "head123",
      }),
    ).toEqual(["log", "--reverse", "--format=%H%x09%P", "-n", "50", "head123"]);

    expect(
      buildCommitRangeLogArgs({
        commitBefore: "before123",
        commitAfter: "after456",
      }),
    ).toEqual(["log", "--reverse", "--format=%H%x09%P", "-n", "50", "before123..after456"]);
  });

  it("parses name-only diff paths", () => {
    expect(parseNameOnlyDiffPaths("locales/en.json\nlocales\\fr.json\n\n")).toEqual([
      "locales/en.json",
      "locales/fr.json",
    ]);
  });

  it("builds scoped diff and patch args", () => {
    expect(
      buildCommitScopedDiffArgs({
        parentSha: "parent",
        commitSha: "child",
        paths: ["locales/**"],
      }),
    ).toEqual(["diff", "--name-only", "parent..child", "--", "locales/**"]);

    expect(
      buildCommitScopedNameStatusDiffArgs({
        parentSha: "parent",
        commitSha: "child",
        paths: ["locales/**"],
      }),
    ).toEqual(["diff", "--name-status", "parent..child", "--", "locales/**"]);
    expect(
      buildCommitScopedNameStatusDiffArgs({
        parentSha: "parent merged",
        commitSha: "merge",
        paths: [],
      }),
    ).toEqual(["diff", "--name-status", "parent..merge", "--"]);

    expect(
      buildCommitScopedPatchArgs({
        parentSha: null,
        commitSha: "root",
        paths: ["locales/en.json"],
      }),
    ).toEqual(["diff", "root", "--", "locales/en.json"]);
  });

  it("parses name-status diff paths for upload excluding deletions", () => {
    const output = [
      "M\tlocales/en.json",
      "D\tlocales/removed.json",
      "A\tlocales/new.json",
      "R100\tlocales/old.json\tlocales/renamed.json",
      "C100\tlocales/copy-src.json\tlocales/copy-dst.json",
    ].join("\n");

    expect(parseNameStatusDiffPathsForUpload(output)).toEqual([
      "locales/copy-dst.json",
      "locales/en.json",
      "locales/new.json",
      "locales/renamed.json",
    ]);
  });

  it("skips commits without configured localisation path changes", () => {
    const patterns = {
      sourcePatterns: ["locales/en.json"],
      targetPatterns: ["locales/{{locale}}.json"],
    };

    expect(
      shouldSkipCommitForPaths({
        changedPaths: ["README.md"],
        patterns,
      }),
    ).toEqual({
      skipped: true,
      reason: "no_configured_localisation_paths_changed",
    });

    expect(
      shouldSkipCommitForPaths({
        changedPaths: ["locales/en.json", "README.md"],
        patterns,
      }),
    ).toEqual({
      skipped: false,
      paths: ["locales/en.json"],
    });
  });

  it("skips commits without configured source path changes", () => {
    const patterns = {
      sourcePatterns: ["locales/en.json"],
      targetPatterns: ["locales/{{locale}}.json"],
    };

    expect(
      shouldSkipCommitForSourcePaths({
        changedPaths: ["locales/fr.json"],
        patterns,
      }),
    ).toEqual({
      skipped: true,
      reason: "no_configured_source_paths_changed",
    });

    expect(
      shouldSkipCommitForSourcePaths({
        changedPaths: ["locales/en.json"],
        patterns,
      }),
    ).toEqual({
      skipped: false,
      paths: ["locales/en.json"],
    });
  });

  it("classifies hl check reports by severity", () => {
    const emptyReport = {
      checks: [],
      findings: [],
      summary: { total: 0 },
    };

    expect(classifyHlCheckReport(emptyReport)).toBe("passed");
    expect(
      classifyHlCheckReport({
        checks: ["keys"],
        findings: [{ type: "missing_key", severity: "warning", sourceFile: "a.json" }],
        summary: { total: 1 },
      }),
    ).toBe("warning");
    expect(
      classifyHlCheckReport({
        checks: ["keys"],
        findings: [{ type: "missing_key", severity: "error", sourceFile: "a.json" }],
        summary: { total: 1 },
      }),
    ).toBe("failed");
  });
});
