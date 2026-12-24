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
import type { TranslationRevisionQaCheck } from "@/lib/qa/revision-qa-check";
import type {
  QaSegmentHistoryFinding,
  QaSegmentHistoryPage,
  QaSegmentHistoryRevision,
  QaSegmentHistoryRun,
} from "@/lib/qa/segment-history";

/**
 * Turns pages of a string's QA history into what the editor's QA tab shows: one group per
 * translation version, newest first, each holding the QA events that touched it. A run belongs
 * to the version current when it started. Consecutive runs with the same outcome fold into one
 * entry, because a daily scan that finds the same thing every day is one fact, not thirty.
 */

export type QaHistoryFilter = "all" | "issues" | "reviews";

/** Every cached QA history in a project, for saves that touch several strings. */
export function qaHistoryQueryKeyRoot(organizationSlug: string, projectId: string) {
  return ["cat-qa-segment-history", organizationSlug, projectId] as const;
}

/** One string's QA history in one locale. */
export function qaHistoryQueryKey(
  organizationSlug: string,
  projectId: string,
  translationKeyId: string,
  targetLocale: string,
) {
  return [
    ...qaHistoryQueryKeyRoot(organizationSlug, projectId),
    translationKeyId,
    targetLocale,
  ] as const;
}

export type QaHistoryRunEntry = {
  kind: "run";
  at: string;
  run: QaSegmentHistoryRun;
  /** Older runs with the same outcome, folded under this one, newest first. */
  repeats: QaSegmentHistoryRun[];
};

export type QaHistorySaveCheckEntry = {
  kind: "save_check";
  at: string;
  revision: QaSegmentHistoryRevision;
  /** Null when the revision was written without a check (import, restore, older write). */
  check: TranslationRevisionQaCheck | null;
};

export type QaHistoryReviewEntry = {
  kind: "review";
  at: string;
  finding: QaSegmentHistoryFinding;
};

export type QaHistoryEntry = QaHistoryRunEntry | QaHistorySaveCheckEntry | QaHistoryReviewEntry;

export type QaHistoryVersion = {
  /** Null for runs from before the earliest version the history holds. */
  revision: QaSegmentHistoryRevision | null;
  entries: QaHistoryEntry[];
};

/**
 * go-svc sends RFC 3339 times with trailing zeros trimmed (`…:00Z`, `…:00.5Z`), so they are not
 * fixed-width and cannot be compared as strings: `Z` sorts after `.`.
 */
function timeOf(at: string) {
  return Date.parse(at);
}

function byTimeDesc(a: { at: string }, b: { at: string }) {
  return timeOf(b.at) - timeOf(a.at);
}

function uniqueById<T extends { id: string }>(items: Iterable<T>): T[] {
  const seen = new Map<string, T>();
  for (const item of items) if (!seen.has(item.id)) seen.set(item.id, item);
  return [...seen.values()];
}

/** What a run found, so runs that found the same thing can fold together. */
export function runOutcomeSignature(run: QaSegmentHistoryRun): string {
  const findings = run.findings
    .map((finding) => `${finding.checkType}:${finding.severity}:${finding.status}`)
    .sort()
    .join(",");
  return `${run.coverage}|${run.notCheckedReason ?? ""}|${findings}`;
}

/** The latest revision written at or before a moment; revisions are newest first. */
function revisionAt(revisions: readonly QaSegmentHistoryRevision[], at: string) {
  const time = timeOf(at);
  return revisions.find((revision) => timeOf(revision.createdAt) <= time) ?? null;
}

function foldRuns(entries: QaHistoryEntry[]): QaHistoryEntry[] {
  const folded: QaHistoryEntry[] = [];
  for (const entry of entries) {
    const previous = folded.at(-1);
    if (
      entry.kind === "run" &&
      previous?.kind === "run" &&
      runOutcomeSignature(previous.run) === runOutcomeSignature(entry.run)
    ) {
      previous.repeats.push(entry.run);
      continue;
    }
    folded.push(entry);
  }
  return folded;
}

/** A review shows once, however many later runs carried the ignore forward. */
function reviewKey(finding: QaSegmentHistoryFinding) {
  return `${finding.checkType}|${finding.reviewedAt}|${finding.reviewedBy ?? ""}`;
}

export function buildQaHistoryTimeline(pages: readonly QaSegmentHistoryPage[]): QaHistoryVersion[] {
  const runs = uniqueById(pages.flatMap((page) => page.runs)).sort((a, b) =>
    byTimeDesc({ at: a.startedAt }, { at: b.startedAt }),
  );
  const revisions = uniqueById(pages.flatMap((page) => page.revisions)).sort((a, b) =>
    byTimeDesc({ at: a.createdAt }, { at: b.createdAt }),
  );

  const groups = new Map<string, QaHistoryVersion>();
  const groupFor = (revision: QaSegmentHistoryRevision | null) => {
    const id = revision?.id ?? "";
    let group = groups.get(id);
    if (!group) {
      group = { revision, entries: [] };
      groups.set(id, group);
    }
    return group;
  };

  for (const revision of revisions) {
    groupFor(revision).entries.push({
      kind: "save_check",
      at: revision.createdAt,
      revision,
      check: revision.qaCheck,
    });
  }

  const reviews = new Set<string>();
  for (const run of runs) {
    groupFor(revisionAt(revisions, run.startedAt)).entries.push({
      kind: "run",
      at: run.startedAt,
      run,
      repeats: [],
    });
    for (const finding of run.findings) {
      if (finding.status !== "ignored" || !finding.reviewedAt) continue;
      const key = reviewKey(finding);
      if (reviews.has(key)) continue;
      reviews.add(key);
      groupFor(revisionAt(revisions, finding.reviewedAt)).entries.push({
        kind: "review",
        at: finding.reviewedAt,
        finding,
      });
    }
  }

  return [...groups.values()]
    .map((group) => ({ ...group, entries: foldRuns(group.entries.sort(byTimeDesc)) }))
    .sort((a, b) => {
      if (!a.revision) return 1;
      if (!b.revision) return -1;
      return byTimeDesc({ at: a.revision.createdAt }, { at: b.revision.createdAt });
    });
}

function saveCheckHasIssues(check: TranslationRevisionQaCheck | null) {
  return Boolean(check && (check.failed.length > 0 || (check.editorReported?.length ?? 0) > 0));
}

export function entryMatchesFilter(entry: QaHistoryEntry, filter: QaHistoryFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "issues":
      return entry.kind === "run"
        ? entry.run.coverage === "issues"
        : entry.kind === "save_check" && saveCheckHasIssues(entry.check);
    case "reviews":
      return (
        entry.kind === "review" || (entry.kind === "save_check" && Boolean(entry.check?.overridden))
      );
  }
}

/** Versions with only the entries the filter keeps; versions left empty are dropped. */
export function filterQaHistory(
  versions: readonly QaHistoryVersion[],
  filter: QaHistoryFilter,
): QaHistoryVersion[] {
  if (filter === "all") return [...versions];
  return versions.flatMap((version) => {
    const entries = version.entries.filter((entry) => entryMatchesFilter(entry, filter));
    return entries.length > 0 ? [{ ...version, entries }] : [];
  });
}

/**
 * The scan check type a revision check id belongs to, for its label. Ids come from go-svc's
 * segment validator (`format-…`, `qa-…`, `length`) or the editor (`spelling`, `glossary-…`).
 */
export function checkTypeForRevisionCheckId(id: string): string {
  if (id === "length") return "length";
  if (id === "spelling") return "spelling";
  if (id === "guideline") return "guideline";
  if (id.startsWith("glossary")) return "glossary_violation";
  if (id.startsWith("qa-custom-check")) return "custom_check";
  if (id.startsWith("qa-")) return id.slice(3).replaceAll("-", "_");
  if (id.startsWith("custom-placeholder") || id.includes("placeholder") || id.includes("token")) {
    return "placeholder_mismatch";
  }
  if (id === "format-whitespace-profile") return "whitespace_mismatch";
  if (id.startsWith("format-")) return "format";
  return id;
}
