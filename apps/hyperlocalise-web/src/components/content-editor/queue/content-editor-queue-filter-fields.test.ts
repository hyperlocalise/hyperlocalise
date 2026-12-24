"use client";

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

import { calendarDay } from "@/components/ui/view-toolbar-filter-values";

import {
  ANY_VALUE,
  clearQueueFilterField,
  clearQueueFilters,
  countQueueFilterFields,
  NO_LABEL_VALUE,
  selectedQueueFilterValues,
  toggleQueueFilterValue,
  type ContentEditorQueueFilterField,
  type ContentEditorQueueFilters,
} from "./content-editor-queue-filter-fields";

const none: ContentEditorQueueFilters = { filter: "all" };

function choose(...picks: [ContentEditorQueueFilterField, string][]) {
  return picks.reduce(
    (filters, [field, value]) => toggleQueueFilterValue(filters, field, value),
    none,
  );
}

/** The fields that are on, without the empty ones. */
function on(filters: ContentEditorQueueFilters) {
  return Object.fromEntries(
    Object.entries(selectedQueueFilterValues(filters)).filter(([, values]) => values.length > 0),
  );
}

describe("queue filter fields", () => {
  it("combines a status with every field the advanced filter holds", () => {
    const filters = choose(
      ["qa_issues", "spelling"],
      ["comments", "with"],
      ["visibility", "hidden"],
      ["status", "needs_review"],
    );
    expect(filters).toEqual({
      filter: "needs_review",
      qualifier: undefined,
      advanced: {
        qaIssues: "with",
        qaIssueType: "spelling",
        comments: "with",
        visibility: "hidden",
      },
    });
    expect(on(filters)).toEqual({
      status: ["needs_review"],
      qa_issues: ["spelling"],
      comments: ["with"],
      visibility: ["hidden"],
    });
  });

  it("uses the quick filter while it is free, and shows the same either way", () => {
    expect(choose(["qa_issues", ANY_VALUE])).toMatchObject({ filter: "qa_issues" });
    expect(on({ filter: "qa_issues" })).toEqual(
      on({ filter: "all", advanced: { qaIssues: "with" } }),
    );
  });

  it("replaces a status with a field that only a quick filter can hold", () => {
    expect(on(choose(["status", "untranslated"], ["translated_by", "agent"]))).toEqual({
      translated_by: ["agent"],
    });
  });

  it("takes a value off when it is chosen again", () => {
    expect(on(choose(["status", "reviewed"], ["status", "reviewed"]))).toEqual({});
    expect(on(choose(["comments", "without"], ["comments", "without"]))).toEqual({});
  });

  it("shows strings with any of the ticked labels, and keeps a mode that is set", () => {
    expect(choose(["labels", "checkout"], ["labels", "legal"]).advanced).toEqual({
      includeLabelMode: "include_any",
      includeLabelIds: ["checkout", "legal"],
    });
    const all: ContentEditorQueueFilters = {
      filter: "all",
      advanced: { includeLabelMode: "include_all", includeLabelIds: ["checkout"] },
    };
    expect(toggleQueueFilterValue(all, "labels", "legal").advanced?.includeLabelMode).toBe(
      "include_all",
    );
    expect(toggleQueueFilterValue(all, "labels", NO_LABEL_VALUE).advanced).toEqual({
      withoutLabels: true,
    });
  });

  it("names a period that ends today, and any other days as chosen ones", () => {
    const week = choose(["added", "last_7_days"]);
    expect(week.advanced).toEqual({ addedFrom: calendarDay(6) });
    expect(on(week)).toEqual({ added: ["last_7_days"] });
    expect(on({ filter: "all", advanced: { addedTo: "2020-01-01" } })).toEqual({
      added: ["custom"],
    });
  });

  it("keeps the strings of a task when filters are cleared", () => {
    const filters: ContentEditorQueueFilters = {
      filter: "hidden",
      advanced: { jobId: "job_1", stringType: "icu" },
    };
    expect(countQueueFilterFields(filters)).toBe(2);
    expect(clearQueueFilterField(filters, "visibility")).toEqual({
      filter: "all",
      advanced: { jobId: "job_1", stringType: "icu" },
    });
    expect(clearQueueFilters(filters)).toEqual({ filter: "all", advanced: { jobId: "job_1" } });
  });
});
