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
import type { ContentSource } from "@/packages/projects/tracking-syncs/content-source";
import { busyProject } from "@/packages/projects/tracking-syncs/sources.fixture";
import { describe, expect, it } from "vite-plus/test";

import type { ProjectLocaleProgressRow } from "@/api/routes/project/project.schema";
import type { ProjectSourceChanges } from "@/lib/go-svc/go-svc-project-api";
import type { JobEventRecord } from "@/lib/job-events/job-events-contract";

import type { ApiJob } from "../../../jobs/_components/job-row";

import {
  buildAttentionItems,
  deriveProjectOverviewFocus,
  mostUrgentSync,
  projectSyncsOf,
  summarizeJobProgress,
} from "./project-overview-focus-model";
import type { OverviewJob } from "./project-overview-languages-model";
import {
  projectOverviewFixture,
  projectOverviewJobsFixture,
  projectOverviewLocaleProgressFixture,
  projectOverviewSourceChangesFixture,
  projectOverviewTmsFixture,
} from "./project-overview.fixture";

function job(overrides: Partial<ApiJob>): ApiJob {
  return { ...projectOverviewJobsFixture[0]!, ...overrides };
}

const approved: ProjectLocaleProgressRow[] = projectOverviewLocaleProgressFixture.map((row) => ({
  ...row,
  words: { total: 10, translated: 10, approved: 10 },
  phrases: { total: 5, translated: 5, approved: 5 },
}));

function focus(input: {
  jobs?: OverviewJob[];
  locales?: ProjectLocaleProgressRow[];
  project?: typeof projectOverviewFixture;
  sourceChanges?: ProjectSourceChanges;
}) {
  return deriveProjectOverviewFocus({
    project: input.project ?? projectOverviewFixture,
    jobs: input.jobs ?? [],
    locales: input.locales ?? approved,
    localesLoaded: true,
    qa: null,
    needsTmsReconnect: false,
    sourceChanges: input.sourceChanges,
  });
}

describe("deriveProjectOverviewFocus", () => {
  it("shows failures before anything else", () => {
    expect(focus({ jobs: [job({ status: "failed" })] }).kind).toBe("attention");
  });

  it("shows a running agent job, then its proposals", () => {
    expect(focus({ jobs: [job({ status: "running", assigneeType: "agent" })] }).kind).toBe(
      "agent-running",
    );
    expect(
      focus({ jobs: [job({ status: "waiting_for_review", assigneeType: "agent" })] }).kind,
    ).toBe("agent-review");
  });

  it("offers translation when words are left, else all caught up", () => {
    expect(focus({ locales: projectOverviewLocaleProgressFixture })).toMatchObject({
      kind: "work-to-translate",
      locales: ["fr-FR", "de-DE", "es-ES"],
    });
    expect(focus({}).kind).toBe("caught-up");
  });

  it("shows what the last sync changed before older untranslated work", () => {
    const locales = projectOverviewLocaleProgressFixture;
    const sourceChanges = projectOverviewSourceChangesFixture;
    expect(focus({ locales, sourceChanges })).toEqual({
      kind: "source-updated",
      changes: sourceChanges,
      // Languages without a translation come before those with an outdated one.
      locales: ["de-DE", "es-ES", "fr-FR"],
    });
    expect(focus({ sourceChanges, jobs: [job({ status: "failed" })] }).kind).toBe("attention");
  });

  it("does not say the source was updated when nothing in it needs work", () => {
    const locales = projectOverviewLocaleProgressFixture;
    const sourceChanges = projectOverviewSourceChangesFixture;
    // The last sync or upload changed no string.
    expect(
      focus({ locales, sourceChanges: { ...sourceChanges, strings: 0, files: [] } }).kind,
    ).toBe("work-to-translate");
    // The project's first files.
    expect(focus({ locales, sourceChanges: { ...sourceChanges, firstImport: true } }).kind).toBe(
      "work-to-translate",
    );
    // Every changed string has an up-to-date translation.
    const done = sourceChanges.locales.map((row) => ({
      ...row,
      untranslatedStrings: 0,
      outdatedStrings: 0,
    }));
    expect(focus({ sourceChanges: { ...sourceChanges, locales: done } }).kind).toBe("caught-up");
  });

  it("asks for review while translated words still await approval", () => {
    const locales = approved.map((row, index) =>
      index === 0 ? { ...row, words: { total: 10, translated: 10, approved: 4 } } : row,
    );
    expect(focus({ locales })).toEqual({
      kind: "ready-to-review",
      words: 6,
      strings: 0,
      locales: [approved[0]!.locale],
    });
  });

  it("is not caught up while a string without words is left", () => {
    const withStrings = (phrases: ProjectLocaleProgressRow["phrases"]) =>
      focus({ locales: approved.map((row, index) => (index === 0 ? { ...row, phrases } : row)) });
    expect(withStrings({ total: 5, translated: 4, approved: 4 })).toEqual({
      kind: "work-to-translate",
      words: 0,
      strings: 1,
      locales: [approved[0]!.locale],
    });
    expect(withStrings({ total: 5, translated: 5, approved: 4 })).toEqual({
      kind: "ready-to-review",
      words: 0,
      strings: 1,
      locales: [approved[0]!.locale],
    });
  });

  it("asks for setup when the project has no languages", () => {
    expect(focus({ project: { ...projectOverviewFixture, targetLocales: [] } }).kind).toBe("setup");
  });

  it("shows the connection for TMS projects", () => {
    expect(focus({ project: projectOverviewTmsFixture })).toEqual({
      kind: "tms",
      status: "connected",
    });
  });
});

describe("buildAttentionItems", () => {
  it("shows a retried job as queued for retry", () => {
    const retried: OverviewJob = { ...job({ id: "retried", status: "queued" }), retried: true };
    expect(buildAttentionItems([retried], null)).toEqual([{ kind: "retry-queued", job: retried }]);
  });

  it("keeps a failure when another job is queued for the same languages", () => {
    const failed = job({ id: "failed", status: "failed", updatedAt: "2026-01-01T00:00:00Z" });
    const queued = job({ id: "queued", status: "queued", updatedAt: "2026-01-02T00:00:00Z" });
    expect(buildAttentionItems([failed, queued], null)).toEqual([{ kind: "failed", job: failed }]);
  });
});

describe("syncs", () => {
  const source = (values: Partial<ContentSource>) => ({
    ...busyProject.sources[0]!,
    ...values,
  });

  it("leaves automations and workflows out", () => {
    const setUpIn = projectSyncsOf(busyProject.sources).map((item) => item.setUpIn);
    expect(new Set(setUpIn)).toEqual(new Set(["sync", "github_integration"]));
  });

  it("lets the most urgent one speak, and the latest of two that are alike", () => {
    const early = source({ id: "early", lastSyncedAt: "2026-01-01T00:00:00Z" });
    const late = source({ id: "late", lastSyncedAt: "2026-01-02T00:00:00Z" });
    expect(mostUrgentSync([early, late])?.id).toBe("late");
    expect(mostUrgentSync([early, late, source({ id: "failed", status: "failed" })])?.id).toBe(
      "failed",
    );
    expect(mostUrgentSync([])).toBeNull();
  });

  it("puts a sync that failed before failed jobs, and leaves the others out", () => {
    const failed = source({ id: "failed", status: "failed" });
    const failedJob = job({ id: "job", status: "failed" });
    expect(
      buildAttentionItems([failedJob], null, [source({}), failed]).map((item) => item.kind),
    ).toEqual(["sync", "failed"]);
  });
});

describe("summarizeJobProgress", () => {
  it("sums the latest progress per locale of the latest run", () => {
    const event = (
      locale: string,
      translatedCount: number,
      createdAt: string,
      workflowRunId = "run_2",
    ) =>
      ({
        id: `${locale}-${createdAt}`,
        jobId: "job",
        workflowRunId,
        actorUserId: null,
        type: "locale_progress",
        locale,
        payload: { translatedCount, totalCount: 60 },
        createdAt,
      }) satisfies JobEventRecord;
    const summary = summarizeJobProgress([
      [
        event("de", 50, "2026-01-01T00:00:00Z", "run_1"),
        event("de", 10, "2026-01-02T00:00:00Z"),
        event("de", 24, "2026-01-02T00:05:00Z"),
        event("es", 60, "2026-01-02T00:06:00Z"),
      ],
    ]);
    expect(summary).toMatchObject({ translated: 84, total: 120 });
  });

  it("leaves out the strings left for people", () => {
    const event = {
      id: "event",
      jobId: "job",
      workflowRunId: "run",
      actorUserId: null,
      type: "locale_progress",
      locale: "de",
      payload: { translatedCount: 20, totalCount: 60, heldCount: 30 },
      createdAt: "2026-01-01T00:00:00Z",
    } satisfies JobEventRecord;
    expect(summarizeJobProgress([[event]])).toMatchObject({ translated: 20, total: 30 });
  });
});
