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
  fileCountsFromProgress,
  planCreateJobGroups,
  plannedSplitJobCount,
  plannedJobCount,
  type CreateJobPlanFile,
} from "./create-job-plan";

function file(label: string): CreateJobPlanFile {
  return { id: `id_${label}`, label, storedFileId: `stored_${label}`, fileFormat: "json" };
}

describe("fileCountsFromProgress", () => {
  it("keeps the most any one language lacks", () => {
    const counts = fileCountsFromProgress([
      [{ sourcePath: "a.json", phrases: { total: 10, translated: 8, approved: 2 } }],
      [{ sourcePath: "a.json", phrases: { total: 10, translated: 3, approved: 3 } }],
    ]);

    expect(counts.get("a.json")).toEqual({ total: 10, untranslated: 7, unapproved: 8 });
  });
});

describe("planCreateJobGroups", () => {
  const countsByPath = fileCountsFromProgress([
    [
      { sourcePath: "big.json", phrases: { total: 100, translated: 0, approved: 0 } },
      { sourcePath: "mid.json", phrases: { total: 60, translated: 60, approved: 0 } },
      { sourcePath: "small.json", phrases: { total: 40, translated: 10, approved: 0 } },
    ],
  ]);
  const files = [file("small.json"), file("mid.json"), file("big.json")];

  it("puts every file in one group without a second assignee", () => {
    const groups = planCreateJobGroups({ files, assigneeIds: [], scope: "all", countsByPath });

    expect(groups).toHaveLength(1);
    expect(groups[0]?.assigneeId).toBeNull();
    expect(groups[0]?.strings).toBe(200);
  });

  it("balances files between assignees by string count", () => {
    const groups = planCreateJobGroups({
      files,
      assigneeIds: ["ana", "ben"],
      scope: "all",
      countsByPath,
    });

    expect(groups.map((group) => [group.assigneeId, group.files.map((f) => f.label)])).toEqual([
      ["ana", ["big.json"]],
      ["ben", ["mid.json", "small.json"]],
    ]);
  });

  it("leaves out files with nothing left to do in a narrowed scope", () => {
    const groups = planCreateJobGroups({
      files,
      assigneeIds: [],
      scope: "untranslated",
      countsByPath,
    });

    expect(groups[0]?.files.map((f) => f.label)).toEqual(["big.json", "small.json"]);
    expect(groups[0]?.strings).toBe(130);
  });

  it("still hands out files whose counts are unknown", () => {
    const groups = planCreateJobGroups({
      files: [file("new.json")],
      assigneeIds: [],
      scope: "untranslated",
      countsByPath,
    });

    expect(groups[0]?.files).toHaveLength(1);
  });
});

describe("plannedJobCount", () => {
  const groups = [
    { assigneeId: "ana", files: [file("a.json"), file("b.json")], strings: 2 },
    { assigneeId: "ben", files: [file("c.json")], strings: 1 },
  ];

  it("counts a job per file for every string and per group otherwise", () => {
    expect(plannedJobCount(groups, "all", false)).toBe(3);
    expect(plannedJobCount(groups, "untranslated", false)).toBe(2);
  });

  it("doubles with a proofread step", () => {
    expect(plannedJobCount(groups, "all", true)).toBe(6);
  });
});

describe("plannedSplitJobCount", () => {
  it.each([
    { people: 3, strings: 40, withReviewStep: false, jobs: 3 },
    { people: 3, strings: 40, withReviewStep: true, jobs: 6 },
    { people: 3, strings: 2, withReviewStep: true, jobs: 4 },
    { people: 3, strings: null, withReviewStep: false, jobs: 3 },
  ])("makes $jobs jobs for $people people and $strings strings", ({ jobs, ...input }) => {
    expect(plannedSplitJobCount(input)).toBe(jobs);
  });
});
