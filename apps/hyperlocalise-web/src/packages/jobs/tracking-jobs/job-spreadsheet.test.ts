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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import type { CustomField } from "@/packages/custom-fields/defining-fields/custom-field";
import { jobFieldsFixture } from "@/packages/custom-fields/defining-fields/custom-fields.fixture";

import { jobSpreadsheetCell } from "./job-spreadsheet";
import type { JobNumbers, TrackedJob } from "./tracked-job";

const intl = createIntl({ locale: "en", messages: {}, timeZone: "Australia/Sydney" });

const numbers: JobNumbers = {
  words: 120,
  strings: 8,
  translatedStrings: 6,
  approvedStrings: 2,
  openComments: 3,
};

const job: TrackedJob = {
  id: "job_1",
  name: "Translate the homepage",
  kind: "translation",
  taskId: "job_1",
  status: "running",
  statusLabel: "Running",
  projectName: null,
  source: { name: "Hyperlocalise", mark: null, label: null },
  locales: ["fr-FR", "ja-JP"],
  dueDate: null,
  updatedAt: "2026-06-05T11:00:00.000Z",
  completedAt: null,
  assigneeNames: [],
  isAgent: false,
  failureReason: null,
  unfinishedLocales: null,
  numbers,
  detailHref: null,
  editorHref: null,
};

const cell = (id: string, changes: Partial<TrackedJob> = {}, field?: CustomField) =>
  jobSpreadsheetCell({ id, label: id, field }, { ...job, ...changes }, intl);

describe("jobSpreadsheetCell", () => {
  it("writes languages as names and people as a list", () => {
    expect(cell("languages")).toBe("French (France), Japanese (Japan)");
    expect(cell("languages", { locales: [] })).toBeNull();
    expect(cell("assignees", { assigneeNames: ["Ada Lovelace", "Otto"] })).toBe(
      "Ada Lovelace, Otto",
    );
    expect(cell("assignees")).toBeNull();
    expect(cell("assignees", { isAgent: true })).toEqual(expect.stringMatching(/agent/i));
  });

  it("has numbers as numbers, and none for a job without strings", () => {
    expect(cell("words")).toBe(120);
    expect(cell("progress")).toEqual({ type: "percent", value: 0.75 });
    expect(cell("comments")).toBe(3);
    expect(cell("words", { numbers: null })).toBeNull();
    expect(cell("progress", { numbers: { ...numbers, strings: 0 } })).toBeNull();
  });

  it("has times in the time zone of the reader", () => {
    expect(cell("updated")).toEqual({
      type: "time",
      value: job.updatedAt,
      timeZone: "Australia/Sydney",
    });
    expect(cell("due")).toBeNull();
  });

  it("has the values of the workspace's own fields by their type", () => {
    const field = (type: CustomField["type"]) => ({ ...jobFieldsFixture[0]!, id: "own", type });
    const own = (type: CustomField["type"], value: string | number) =>
      cell("own", { fieldValues: { own: value } }, field(type));
    expect(own("number", 5)).toBe(5);
    expect(own("date", "2026-07-01")).toEqual({ type: "day", value: "2026-07-01" });
    expect(own("url", "https://brief.test")).toEqual({ type: "link", href: "https://brief.test" });
    expect(own("text", "PO 4711")).toBe("PO 4711");
    expect(cell("own", {}, field("text"))).toBeNull();
  });
});
