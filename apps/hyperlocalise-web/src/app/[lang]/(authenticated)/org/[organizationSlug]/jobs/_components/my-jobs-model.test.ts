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

import type { JobRow } from "./job-row";
import {
  buildMyJobsSections,
  classifyMyJob,
  groupRelatedJobs,
  myJobRowAction,
  pickDefaultMyJobsTab,
  STALE_AFTER_MS,
  stripDefaultTitleTimestamp,
} from "./my-jobs-model";

const NOW = Date.parse("2026-12-02T12:00:00.000Z");

function iso(offsetMs: number) {
  return new Date(NOW + offsetMs).toISOString();
}

function job(overrides: Partial<JobRow> & { id: string }): JobRow {
  return {
    projectId: "project_1",
    projectName: "Website",
    createdByUserId: "user_1",
    kind: "translation",
    type: "file",
    status: "queued",
    createdAt: iso(-60_000),
    updatedAt: iso(-60_000),
    completedAt: null,
    workflowRunId: null,
    lastError: null,
    inputPayload: {},
    outcomeKind: null,
    outcomePayload: null,
    reviewCriteria: null,
    reviewTargetLocale: null,
    syncConnectorKind: null,
    syncDirection: null,
    assetType: null,
    assetOperation: null,
    externalProviderKind: null,
    externalTaskId: null,
    externalStatus: null,
    externalTitle: null,
    externalDueDate: null,
    externalTargetLocales: null,
    externalAssignedUsers: null,
    externalSyncState: null,
    ...overrides,
  };
}

function fileJob(id: string, locale: string, overrides: Partial<JobRow> = {}) {
  return job({
    id,
    inputPayload: { sourceFileId: "file_1", targetLocales: [locale] },
    ...overrides,
  });
}

describe("classifyMyJob", () => {
  it("puts review and failures in attention on both tabs", () => {
    for (const tab of ["assigned", "created"] as const) {
      expect(classifyMyJob(job({ id: "a", status: "waiting_for_review" }), tab, NOW)).toBe(
        "attention",
      );
      expect(classifyMyJob(job({ id: "b", status: "failed" }), tab, NOW)).toBe("attention");
    }
  });

  it("treats a queued job as to-do only when it is assigned to you", () => {
    const queued = job({ id: "q", status: "queued" });
    expect(classifyMyJob(queued, "assigned", NOW)).toBe("attention");
    expect(classifyMyJob(queued, "created", NOW)).toBe("in_progress");
  });

  it("does not ask for a task that waits for the step before it", () => {
    const waiting = { ...job({ id: "w", status: "queued" }), afterJobId: "job_before" };
    expect(classifyMyJob(waiting, "assigned", NOW)).toBe("in_progress");
    const opened = { ...job({ id: "o", status: "waiting_for_review" }), afterJobId: "job_before" };
    expect(classifyMyJob(opened, "assigned", NOW)).toBe("attention");
  });

  it("sets open jobs with no update for a month apart, but never failures or closed jobs", () => {
    const old = iso(-STALE_AFTER_MS - 1);
    expect(classifyMyJob(job({ id: "q", updatedAt: old }), "assigned", NOW)).toBe("stale");
    expect(
      classifyMyJob(
        job({ id: "d", updatedAt: old, externalDueDate: iso(86_400_000) }),
        "assigned",
        NOW,
      ),
    ).toBe("attention");
    expect(classifyMyJob(job({ id: "f", status: "failed", updatedAt: old }), "created", NOW)).toBe(
      "attention",
    );
    expect(
      classifyMyJob(job({ id: "s", status: "succeeded", updatedAt: old }), "created", NOW),
    ).toBe("completed");
  });
});

describe("groupRelatedJobs", () => {
  it("folds one file's jobs made together into one item", () => {
    const items = groupRelatedJobs([
      fileJob("it", "it-IT"),
      fileJob("es", "es-ES", { createdAt: iso(-120_000) }),
      fileJob("pt", "pt-BR", { createdAt: iso(-180_000) }),
    ]);
    expect(items).toHaveLength(1);
    expect(items[0]?.jobs.map((item) => item.id)).toEqual(["it", "es", "pt"]);
  });

  it("keeps runs of the same file on different days apart", () => {
    const items = groupRelatedJobs([
      fileJob("today", "it-IT"),
      fileJob("yesterday", "it-IT", { createdAt: iso(-86_400_000) }),
    ]);
    expect(items).toHaveLength(2);
  });

  it("does not fold jobs in different states, owned by different people, or from a provider", () => {
    expect(
      groupRelatedJobs([fileJob("a", "it-IT"), fileJob("b", "es-ES", { status: "running" })]),
    ).toHaveLength(2);
    expect(
      groupRelatedJobs([
        fileJob("a", "it-IT", { ownerUserId: "user_a" }),
        fileJob("b", "es-ES", { ownerUserId: "user_b" }),
      ]),
    ).toHaveLength(2);
    expect(
      groupRelatedJobs([
        fileJob("a", "it-IT", { externalProviderKind: "crowdin" }),
        fileJob("b", "es-ES", { externalProviderKind: "crowdin" }),
      ]),
    ).toHaveLength(2);
  });
});

describe("groupRelatedJobs with the steps of a chain", () => {
  const task = (id: string, locale: string, title: string, step: "edit" | "proofread") =>
    job({
      id,
      kind: "proofread",
      status: "succeeded",
      inputPayload: {
        sourceFileId: "file_1",
        targetLocales: [locale],
        metadata: { title, workflowTaskStep: step },
      },
    });
  const rows = (jobs: JobRow[]) =>
    groupRelatedJobs(jobs).map((item) => item.jobs.map(({ id }) => id));

  it("keeps a post-edit and a proofread of one file apart", () => {
    expect(
      rows([
        task("edit-it", "it-IT", "Post-edit: home.json · 2026-12-02 11:58", "edit"),
        task("proof-it", "it-IT", "Proofread: home.json · 2026-12-02 11:58", "proofread"),
        task("edit-es", "es-ES", "Post-edit: home.json · 2026-12-02 11:59", "edit"),
        task("proof-es", "es-ES", "Proofread: home.json · 2026-12-02 11:59", "proofread"),
      ]),
    ).toEqual([
      ["edit-it", "edit-es"],
      ["proof-it", "proof-es"],
    ]);
  });

  it("keeps steps of the same kind with other titles apart", () => {
    expect(
      rows([
        task("first", "it-IT", "Proofread: home.json", "proofread"),
        task("second", "es-ES", "Final check: home.json", "proofread"),
      ]),
    ).toEqual([["first"], ["second"]]);
  });

  it("never lists one language twice in a row", () => {
    expect(
      rows([
        task("first-it", "it-IT", "Proofread: home.json", "proofread"),
        task("second-it", "it-IT", "Proofread: home.json", "proofread"),
        task("first-es", "es-ES", "Proofread: home.json", "proofread"),
        task("second-es", "es-ES", "Proofread: home.json", "proofread"),
      ]),
    ).toEqual([
      ["first-it", "first-es"],
      ["second-it", "second-es"],
    ]);
  });
});

describe("buildMyJobsSections", () => {
  it("orders sections by what needs doing and drops empty ones", () => {
    const sections = buildMyJobsSections(
      [
        job({ id: "done", status: "succeeded" }),
        job({ id: "review", status: "waiting_for_review" }),
        job({ id: "running", status: "running" }),
      ],
      "created",
      NOW,
    );
    expect(sections.map((section) => section.intent)).toEqual([
      "attention",
      "in_progress",
      "completed",
    ]);
  });

  it("lists what a manager marked as urgent first, apart from the same file's other tasks", () => {
    const task = {
      status: "waiting_for_review",
      inputPayload: { sourceFileId: "file-1" },
    } as const;
    const [attention] = buildMyJobsSections(
      [
        job({
          ...task,
          id: "fr",
          inputPayload: { ...task.inputPayload, targetLocales: ["fr-FR"] },
        }),
        job({ id: "failed", status: "failed" }),
        job({
          ...task,
          id: "de",
          inputPayload: { ...task.inputPayload, targetLocales: ["de-DE"] },
          urgent: true,
        }),
      ],
      "assigned",
      NOW,
    );
    expect(attention?.items.map((item) => item.jobs.map(({ id }) => id))).toEqual([
      ["de"],
      ["failed"],
      ["fr"],
    ]);
  });

  it("lists failures before reviews", () => {
    const [attention] = buildMyJobsSections(
      [
        job({ id: "review", status: "waiting_for_review" }),
        job({ id: "failed", status: "failed" }),
      ],
      "created",
      NOW,
    );
    expect(attention?.items.map((item) => item.jobs[0]?.id)).toEqual(["failed", "review"]);
  });

  it("counts jobs, not folded rows", () => {
    const [completed] = buildMyJobsSections(
      [
        fileJob("it", "it-IT", { status: "succeeded" }),
        fileJob("es", "es-ES", { status: "succeeded" }),
      ],
      "created",
      NOW,
    );
    expect(completed?.items).toHaveLength(1);
    expect(completed?.jobCount).toBe(2);
  });
});

describe("pickDefaultMyJobsTab", () => {
  it("opens the tab with active work, else the one with any jobs", () => {
    const open = job({ id: "open" });
    const closed = job({ id: "closed", status: "succeeded" });
    expect(pickDefaultMyJobsTab([open], [open], NOW)).toBe("assigned");
    expect(pickDefaultMyJobsTab([closed], [open], NOW)).toBe("created");
    expect(pickDefaultMyJobsTab([closed], [closed], NOW)).toBe("assigned");
    expect(pickDefaultMyJobsTab([], [closed], NOW)).toBe("created");
    expect(pickDefaultMyJobsTab([], [], NOW)).toBe("assigned");
  });

  it("does not let an idle task pull you onto its tab", () => {
    const idle = job({ id: "idle", updatedAt: iso(-STALE_AFTER_MS - 1) });
    expect(pickDefaultMyJobsTab([idle], [job({ id: "open" })], NOW)).toBe("created");
  });
});

describe("stripDefaultTitleTimestamp", () => {
  it("drops the generated time and keeps other titles", () => {
    expect(stripDefaultTitleTimestamp("en-US.json · 2026-11-28 11:03")).toBe("en-US.json");
    expect(stripDefaultTitleTimestamp("Homepage launch")).toBe("Homepage launch");
  });
});

describe("myJobRowAction", () => {
  const editor = { canOpenEditor: true } as const;

  it("gives reviews and assigned to-dos the only primary button", () => {
    expect(
      myJobRowAction(job({ id: "r", status: "waiting_for_review" }), {
        ...editor,
        tab: "created",
        intent: "attention",
      }),
    ).toEqual({ kind: "review", emphasis: "primary" });
    expect(
      myJobRowAction(job({ id: "q" }), { ...editor, tab: "assigned", intent: "attention" }),
    ).toEqual({ kind: "open_editor", emphasis: "primary" });
  });

  it("points failures at the error", () => {
    expect(
      myJobRowAction(job({ id: "f", status: "failed" }), {
        ...editor,
        tab: "created",
        intent: "attention",
      }),
    ).toEqual({ kind: "view_error", emphasis: "outline" });
  });

  it("keeps finished work quiet and background work bare", () => {
    expect(
      myJobRowAction(job({ id: "s", status: "succeeded" }), {
        ...editor,
        tab: "created",
        intent: "completed",
      }),
    ).toEqual({ kind: "open_editor", emphasis: "quiet" });
    expect(
      myJobRowAction(job({ id: "r", status: "running" }), {
        ...editor,
        tab: "created",
        intent: "in_progress",
      }),
    ).toBeNull();
    expect(
      myJobRowAction(job({ id: "c", status: "cancelled" }), {
        ...editor,
        tab: "created",
        intent: "completed",
      }),
    ).toBeNull();
  });

  it("falls back to details when the editor is closed to you", () => {
    expect(
      myJobRowAction(job({ id: "r", status: "waiting_for_review" }), {
        canOpenEditor: false,
        tab: "assigned",
        intent: "attention",
      }),
    ).toEqual({ kind: "details", emphasis: "outline" });
  });
});
