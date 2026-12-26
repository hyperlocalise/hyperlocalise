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

import { getDueUrgency } from "@/lib/time-zone/due-urgency";

import {
  buildJobDetailHref,
  compareJobsDueSoonestFirst,
  jobDueDate,
  readJobsViewMode,
  writeJobsViewMode,
} from "./jobs-view-helpers";

describe("jobs-view-helpers", () => {
  it("builds project job detail hrefs", () => {
    expect(buildJobDetailHref("acme", "project-1", "job-1")).toBe(
      "/org/acme/projects/project-1/jobs/job-1",
    );
    expect(buildJobDetailHref("acme", null, "job-1")).toBeNull();
    expect(buildJobDetailHref("acme", null, "ext:crowdin:project-1:job-1")).toBe(
      "/org/acme/projects/ext%3Acrowdin%3Aproject-1/jobs/ext%3Acrowdin%3Aproject-1%3Ajob-1",
    );
  });

  it("persists project jobs view mode in local storage", () => {
    const storage = new Map<string, string>();
    const originalWindow = globalThis.window;

    Object.defineProperty(globalThis, "window", {
      configurable: true,
      value: {
        localStorage: {
          getItem: (key: string) => storage.get(key) ?? null,
          setItem: (key: string, value: string) => {
            storage.set(key, value);
          },
        },
      },
    });

    try {
      expect(readJobsViewMode()).toBe("kanban");
      writeJobsViewMode("row");
      expect(readJobsViewMode()).toBe("row");
    } finally {
      Object.defineProperty(globalThis, "window", {
        configurable: true,
        value: originalWindow,
      });
    }
  });

  it("defaults to kanban and skips writes when storage is unavailable", () => {
    expect(readJobsViewMode()).toBe("kanban");
    expect(() => writeJobsViewMode("row")).not.toThrow();
    expect(readJobsViewMode()).toBe("kanban");
  });
});

describe("jobDueDate", () => {
  it("prefers the provider due date, then the native dueAt", () => {
    expect(
      jobDueDate({
        externalDueDate: "2026-05-01T00:00:00.000Z",
        dueAt: "2026-06-01T00:00:00.000Z",
      }),
    ).toBe("2026-05-01T00:00:00.000Z");
    expect(
      jobDueDate({
        externalDueDate: null,
        dueAt: "2026-06-01T00:00:00.000Z",
      }),
    ).toBe("2026-06-01T00:00:00.000Z");
    expect(jobDueDate({ externalDueDate: null })).toBeNull();
  });
});

describe("compareJobsDueSoonestFirst", () => {
  it("uses the native dueAt only when no provider date exists", () => {
    const job = (id: string, dueAt: string | null, externalDueDate: string | null = null) => ({
      id,
      dueAt,
      externalDueDate,
      updatedAt: "2026-06-01T00:00:00.000Z",
      completedAt: null,
    });
    const jobs = [
      job("undated", null),
      job("later", "2026-06-10T00:00:00.000Z"),
      job("sooner", "2026-06-03T00:00:00.000Z"),
      job("provider", "2026-06-20T00:00:00.000Z", "2026-06-01T00:00:00.000Z"),
    ];

    expect(jobs.toSorted(compareJobsDueSoonestFirst).map((item) => item.id)).toEqual([
      "provider",
      "sooner",
      "later",
      "undated",
    ]);
  });
});

describe("getDueUrgency", () => {
  const now = Date.UTC(2026, 5, 6, 12, 0, 0);

  it("classifies due dates relative to now", () => {
    expect(getDueUrgency(null, now)).toBeNull();
    expect(getDueUrgency("not a date", now)).toBeNull();
    expect(getDueUrgency(new Date(now - 60_000).toISOString(), now)).toBe("overdue");
    expect(getDueUrgency(new Date(now + 3_600_000).toISOString(), now)).toBe("soon");
    expect(getDueUrgency(new Date(now + 3 * 86_400_000).toISOString(), now)).toBe("upcoming");
  });
});
