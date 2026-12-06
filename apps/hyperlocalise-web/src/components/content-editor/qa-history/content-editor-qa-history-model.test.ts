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

import type {
  QaSegmentHistoryFinding,
  QaSegmentHistoryPage,
  QaSegmentHistoryRevision,
  QaSegmentHistoryRun,
} from "@/lib/qa/segment-history";

import {
  buildQaHistoryTimeline,
  checkTypeForRevisionCheckId,
  filterQaHistory,
} from "./content-editor-qa-history-model";

function finding(overrides: Partial<QaSegmentHistoryFinding> = {}): QaSegmentHistoryFinding {
  return {
    id: "f1",
    checkType: "placeholder_mismatch",
    severity: "error",
    status: "open",
    message: "Missing {name}",
    origin: "automatic",
    targetText: "Bonjour",
    ignoreReason: null,
    reviewedBy: null,
    reviewedAt: null,
    mqmDimension: null,
    mqmSubcategory: null,
    mqmSeverity: null,
    ...overrides,
  };
}

function run(
  id: string,
  startedAt: string,
  overrides: Partial<QaSegmentHistoryRun> = {},
): QaSegmentHistoryRun {
  return {
    id,
    source: "scheduled",
    sourceRef: null,
    startedAt,
    completedAt: startedAt,
    coverage: "passed",
    notCheckedReason: null,
    findings: [],
    ...overrides,
  };
}

function revision(
  id: string,
  createdAt: string,
  overrides: Partial<QaSegmentHistoryRevision> = {},
): QaSegmentHistoryRevision {
  return {
    id,
    text: id,
    status: "draft",
    provenance: "manual",
    origin: "human",
    actorKind: "user",
    actor: "Ada",
    jobId: null,
    createdAt,
    qaCheck: null,
    ...overrides,
  };
}

function page(overrides: Partial<QaSegmentHistoryPage>): QaSegmentHistoryPage {
  return {
    translationKeyId: "k",
    targetLocale: "fr",
    runs: [],
    revisions: [],
    nextCursor: null,
    ...overrides,
  };
}

describe("buildQaHistoryTimeline", () => {
  it("groups runs under the version current when they started, newest first", () => {
    const versions = buildQaHistoryTimeline([
      page({
        runs: [
          run("r3", "2026-12-04T00:00:00Z"),
          run("r2", "2026-12-02T00:00:00Z", { coverage: "issues", findings: [finding()] }),
        ],
        revisions: [revision("v2", "2026-12-03T00:00:00Z")],
        nextCursor: "next",
      }),
      page({
        runs: [run("r1", "2026-11-30T00:00:00Z")],
        revisions: [revision("v2", "2026-12-03T00:00:00Z"), revision("v1", "2026-12-01T00:00:00Z")],
      }),
    ]);

    expect(versions.map((version) => version.revision?.id ?? null)).toEqual(["v2", "v1", null]);
    expect(versions[0].entries.map((entry) => entry.kind)).toEqual(["run", "save_check"]);
    expect(
      versions[1].entries.map((entry) => (entry.kind === "run" ? entry.run.id : entry.kind)),
    ).toEqual(["r2", "save_check"]);
    expect(versions[2].entries).toHaveLength(1);
  });

  it("orders times by instant, not by text, when go-svc trims fractional zeros", () => {
    // RFC 3339 with trailing zeros trimmed: as text, "…:00Z" sorts after "…:00.5Z".
    const versions = buildQaHistoryTimeline([
      page({
        runs: [run("r1", "2026-12-03T00:00:00.5Z")],
        revisions: [revision("v1", "2026-12-03T00:00:00Z")],
      }),
    ]);

    expect(versions.map((version) => version.revision?.id ?? null)).toEqual(["v1"]);
    expect(versions[0].entries.map((entry) => entry.kind)).toEqual(["run", "save_check"]);
  });

  it("folds consecutive runs with the same outcome", () => {
    const versions = buildQaHistoryTimeline([
      page({
        runs: [
          run("r4", "2026-12-04T00:00:00Z"),
          run("r3", "2026-12-03T00:00:00Z"),
          run("r2", "2026-12-02T00:00:00Z", { coverage: "issues", findings: [finding()] }),
          run("r1", "2026-12-01T00:00:00Z"),
        ],
      }),
    ]);

    const entries = versions[0].entries;
    expect(entries).toHaveLength(3);
    expect(entries[0].kind === "run" && entries[0].repeats.map((repeat) => repeat.id)).toEqual([
      "r3",
    ]);
  });

  it("shows a review once, at the time it was made", () => {
    const ignored = finding({
      status: "ignored",
      reviewedAt: "2026-12-02T12:00:00Z",
      reviewedBy: "Ada",
    });
    const versions = buildQaHistoryTimeline([
      page({
        runs: [
          run("r2", "2026-12-03T00:00:00Z", {
            coverage: "issues",
            findings: [{ ...ignored, id: "f2" }],
          }),
          run("r1", "2026-12-02T00:00:00Z", { coverage: "issues", findings: [finding()] }),
        ],
      }),
    ]);

    const reviews = versions[0].entries.filter((entry) => entry.kind === "review");
    expect(reviews).toHaveLength(1);
    expect(reviews[0].at).toBe("2026-12-02T12:00:00Z");
  });
});

describe("filterQaHistory", () => {
  const versions = buildQaHistoryTimeline([
    page({
      runs: [
        run("r2", "2026-12-03T00:00:00Z"),
        run("r1", "2026-12-02T00:00:00Z", {
          coverage: "issues",
          findings: [finding({ status: "ignored", reviewedAt: "2026-12-02T01:00:00Z" })],
        }),
      ],
      revisions: [
        revision("v1", "2026-12-01T00:00:00Z", {
          qaCheck: {
            version: 1,
            checkedBy: "server",
            trigger: "editor_save",
            modes: [],
            failed: [{ id: "length", status: "fail" }],
            overridden: true,
          },
        }),
      ],
    }),
  ]);

  it("keeps only scans and saves with issues", () => {
    const kept = filterQaHistory(versions, "issues").flatMap((version) => version.entries);
    expect(kept.map((entry) => entry.kind)).toEqual(["run", "save_check"]);
  });

  it("keeps reviews and saves past warnings", () => {
    const kept = filterQaHistory(versions, "reviews").flatMap((version) => version.entries);
    expect(kept.map((entry) => entry.kind)).toEqual(["review", "save_check"]);
  });
});

describe("checkTypeForRevisionCheckId", () => {
  it("maps validator and editor ids to scan check types", () => {
    expect(checkTypeForRevisionCheckId("qa-same-as-source")).toBe("same_as_source");
    expect(checkTypeForRevisionCheckId("format-placeholder-mismatch")).toBe("placeholder_mismatch");
    expect(checkTypeForRevisionCheckId("custom-placeholder-0")).toBe("placeholder_mismatch");
    expect(checkTypeForRevisionCheckId("glossary-compliance")).toBe("glossary_violation");
    expect(checkTypeForRevisionCheckId("length")).toBe("length");
  });
});
