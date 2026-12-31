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
  buildMyJobsSections,
  classifyMyJob,
  countActiveJobs,
  groupRelatedJobs,
  myJobRowAction,
  pickDefaultMyJobsTab,
  STALE_AFTER_MS,
  type SortableJob,
} from "./my-jobs-sections";

const NOW = Date.parse("2026-12-02T12:00:00.000Z");

function iso(offsetMs: number) {
  return new Date(NOW + offsetMs).toISOString();
}

function job(overrides: Partial<SortableJob> & { id: string }): SortableJob {
  return {
    status: "queued",
    createdAt: iso(-60_000),
    updatedAt: iso(-60_000),
    completedAt: null,
    dueDate: null,
    locales: [],
    isWaiting: false,
    requestKey: null,
    ...overrides,
  };
}

function fileJob(id: string, locale: string, overrides: Partial<SortableJob> = {}) {
  return job({ id, requestKey: "file_1", locales: [locale], ...overrides });
}

describe("classifyMyJob", () => {
  it("files a failure that is settled under completed work", () => {
    const settled = job({ id: "f", status: "failed", failureSettled: true });
    expect(classifyMyJob(settled, "created", NOW)).toBe("completed");
    expect(countActiveJobs([settled], NOW)).toBe(0);
  });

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
    const waiting = job({ id: "w", status: "queued", isWaiting: true });
    expect(classifyMyJob(waiting, "assigned", NOW)).toBe("in_progress");
    const opened = job({ id: "o", status: "waiting_for_review", isWaiting: true });
    expect(classifyMyJob(opened, "assigned", NOW)).toBe("attention");
  });

  it("sets open jobs with no update for a month apart, but never failures or closed jobs", () => {
    const old = iso(-STALE_AFTER_MS - 1);
    expect(classifyMyJob(job({ id: "q", updatedAt: old }), "assigned", NOW)).toBe("stale");
    expect(
      classifyMyJob(job({ id: "d", updatedAt: old, dueDate: iso(86_400_000) }), "assigned", NOW),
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

  it("does not fold jobs in different states, from different requests, or with no request", () => {
    const rows = (overrides: Partial<SortableJob>) =>
      groupRelatedJobs([fileJob("a", "it-IT"), fileJob("b", "es-ES", overrides)]);
    expect(rows({})).toHaveLength(1);
    expect(rows({ status: "running" })).toHaveLength(2);
    expect(rows({ requestKey: "file_2" })).toHaveLength(2);
    expect(rows({ requestKey: null })).toHaveLength(2);
  });

  it("never lists one language twice in a row", () => {
    const items = groupRelatedJobs([
      fileJob("first-it", "it-IT"),
      fileJob("second-it", "it-IT"),
      fileJob("first-es", "es-ES"),
      fileJob("second-es", "es-ES"),
    ]);
    expect(items.map((item) => item.jobs.map(({ id }) => id))).toEqual([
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
    const [attention] = buildMyJobsSections(
      [
        fileJob("fr", "fr-FR", { status: "waiting_for_review" }),
        job({ id: "failed", status: "failed" }),
        fileJob("de", "de-DE", { status: "waiting_for_review", urgent: true }),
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
