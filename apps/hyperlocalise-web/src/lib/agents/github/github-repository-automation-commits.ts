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
import type { HlCheckReport } from "@/lib/providers/provider-job-qa/hl-check-types";

import {
  filterPathsToLocalisationScope,
  filterPathsToSourceScope,
  type I18nBucketFilePatterns,
} from "./github-repository-automation-localisation-paths";

export type AutomationCommitRef = {
  sha: string;
  parentSha: string | null;
};

const ZERO_SHA = "0000000000000000000000000000000000000000";

/** Git's name for a tree without files, which every repository knows. */
export const EMPTY_TREE_SHA = "4b825dc642cb6eb9a060e54bf8d69288fbee4904";

export const GITHUB_REPOSITORY_AUTOMATION_COMMIT_LOG_LIMIT = 50;

export function isZeroCommitSha(sha: string | null | undefined): boolean {
  return !sha || sha === ZERO_SHA;
}

export function parseCommitLogLines(output: string): AutomationCommitRef[] {
  const commits: AutomationCommitRef[] = [];

  for (const line of output.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    const [sha, parentSha] = trimmed.split("\t");
    if (!sha) {
      continue;
    }

    commits.push({
      sha,
      parentSha: parentSha && parentSha.length > 0 ? parentSha : null,
    });
  }

  return commits;
}

export function buildCommitRangeLogArgs(input: {
  commitBefore: string | null | undefined;
  commitAfter: string | null | undefined;
}): string[] {
  if (!input.commitAfter) {
    return [];
  }

  const limit = String(GITHUB_REPOSITORY_AUTOMATION_COMMIT_LOG_LIMIT);

  if (isZeroCommitSha(input.commitBefore)) {
    return ["log", "--reverse", "--format=%H%x09%P", "-n", limit, input.commitAfter];
  }

  if (!input.commitBefore) {
    return ["log", "--reverse", "--format=%H%x09%P", "-n", limit, input.commitAfter];
  }

  return [
    "log",
    "--reverse",
    "--format=%H%x09%P",
    "-n",
    limit,
    `${input.commitBefore}..${input.commitAfter}`,
  ];
}

export function parseNameOnlyDiffPaths(output: string): string[] {
  const unique = new Set<string>();

  for (const line of output.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }
    unique.add(trimmed.replaceAll("\\", "/"));
  }

  return [...unique].sort();
}

export function buildCommitScopedDiffArgs(input: {
  parentSha: string | null;
  commitSha: string;
  paths: string[];
}): string[] {
  const range = input.parentSha ? `${input.parentSha}..${input.commitSha}` : input.commitSha;
  const args = ["diff", "--name-only", range, "--"];

  for (const path of input.paths) {
    args.push(path);
  }

  return args;
}

/**
 * Lists the files that a merge itself changed: those that differ from every parent, such as one
 * with a resolved conflict. The rest came unchanged from a commit that was there before.
 */
export function buildMergeCommitPathsArgs(input: { commitSha: string; paths: string[] }): string[] {
  return [
    "diff-tree",
    "-c",
    "-r",
    "--no-commit-id",
    "--name-only",
    input.commitSha,
    "--",
    ...input.paths,
  ];
}

/** Lists what a commit changed. Every file of a commit without a parent counts as added. */
export function buildCommitScopedNameStatusDiffArgs(input: {
  parentSha: string | null;
  commitSha: string;
  paths: string[];
}): string[] {
  // Git lists a merge commit's parents with spaces between them. The first is the branch it went into.
  const from = input.parentSha?.split(" ")[0] || EMPTY_TREE_SHA;
  const range = `${from}..${input.commitSha}`;
  const args = ["diff", "--name-status", range, "--"];

  for (const path of input.paths) {
    args.push(path);
  }

  return args;
}

/**
 * Paths present at the commit tip that can be read for upload.
 * Excludes deletions; renames and copies resolve to the post-change path.
 */
export function parseNameStatusDiffPathsForUpload(output: string): string[] {
  const unique = new Set<string>();

  for (const line of output.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed) {
      continue;
    }

    const parts = trimmed.split("\t");
    if (parts.length < 2) {
      continue;
    }

    const status = parts[0] ?? "";
    const statusCode = status.charAt(0);

    if (statusCode === "D") {
      continue;
    }

    const path =
      statusCode === "R" || statusCode === "C" || statusCode === "T"
        ? (parts.at(-1) ?? "")
        : (parts[1] ?? "");

    if (!path) {
      continue;
    }

    unique.add(path.replaceAll("\\", "/"));
  }

  return [...unique].sort();
}

export function buildCommitScopedPatchArgs(input: {
  parentSha: string | null;
  commitSha: string;
  paths: string[];
}): string[] {
  const range = input.parentSha ? `${input.parentSha}..${input.commitSha}` : input.commitSha;
  const args = ["diff", range, "--"];

  for (const path of input.paths) {
    args.push(path);
  }

  return args;
}

export function classifyHlCheckReport(report: HlCheckReport): "passed" | "warning" | "failed" {
  const findings = report.findings ?? [];
  if (findings.length === 0) {
    return "passed";
  }

  const hasError = findings.some((finding) => finding.severity === "error");
  if (hasError) {
    return "failed";
  }

  const hasWarning = findings.some((finding) => finding.severity === "warning");
  if (hasWarning) {
    return "warning";
  }

  return "passed";
}

export function shouldSkipCommitForSourcePaths(input: {
  changedPaths: string[];
  patterns: I18nBucketFilePatterns;
}): { skipped: true; reason: string } | { skipped: false; paths: string[] } {
  const scopedPaths = filterPathsToSourceScope(input.changedPaths, input.patterns);
  if (scopedPaths.length === 0) {
    return {
      skipped: true,
      reason: "no_configured_source_paths_changed",
    };
  }

  return { skipped: false, paths: scopedPaths };
}

export function shouldSkipCommitForPaths(input: {
  changedPaths: string[];
  patterns: I18nBucketFilePatterns;
}): { skipped: true; reason: string } | { skipped: false; paths: string[] } {
  const scopedPaths = filterPathsToLocalisationScope(input.changedPaths, input.patterns);
  if (scopedPaths.length === 0) {
    return {
      skipped: true,
      reason: "no_configured_localisation_paths_changed",
    };
  }

  return { skipped: false, paths: scopedPaths };
}

export function buildSuggestedFixesFromHlCheckReport(report: HlCheckReport) {
  return (report.findings ?? [])
    .filter((finding) => finding.severity === "error" || finding.severity === "warning")
    .slice(0, 20)
    .map((finding) => ({
      type: finding.type,
      severity: finding.severity,
      locale: finding.locale ?? null,
      sourceFile: finding.sourceFile,
      targetFile: finding.targetFile ?? null,
      key: finding.key ?? null,
      message: finding.message ?? null,
    }));
}
