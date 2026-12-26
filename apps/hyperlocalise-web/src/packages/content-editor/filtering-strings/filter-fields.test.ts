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

import {
  ANY_VALUE,
  clearQueueFilterField,
  clearQueueFilters,
  COMMENT_TEXT_VALUE,
  countQueueFilterFields,
  NO_LABEL_VALUE,
  normalizeQueueFilters,
  selectedQueueFilterValues,
  setCommentTextFilter,
  toggleQueueFilterValue,
  type ContentEditorQueueFilterField,
  type ContentEditorQueueFilters,
} from "./filter-fields";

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

  it("looks for a text in comments in place of with or without comments", () => {
    const filters = setCommentTextFilter(
      choose(["comments", "without"], ["status", "needs_review"]),
      " wrong price ",
    );
    expect(filters).toEqual({
      filter: "needs_review",
      qualifier: undefined,
      advanced: { commentText: "wrong price" },
    });
    expect(on(filters)).toEqual({ status: ["needs_review"], comments: [COMMENT_TEXT_VALUE] });
    expect(countQueueFilterFields(filters)).toBe(2);

    expect(on(toggleQueueFilterValue(filters, "comments", "with"))).toEqual({
      status: ["needs_review"],
      comments: ["with"],
    });
    expect(on(setCommentTextFilter(filters, "  "))).toEqual({ status: ["needs_review"] });
    expect(on(clearQueueFilterField(filters, "comments"))).toEqual({ status: ["needs_review"] });
  });

  it("keeps a status and every other field on together", () => {
    const filters = choose(
      ["translated_by", "agent"],
      ["status", "needs_review"],
      ["has_issues", ANY_VALUE],
      ["origin", "machine"],
      ["machine_translated", "translation_job"],
      ["excluded_labels", "legal"],
    );
    expect(filters).toEqual({
      filter: "needs_review",
      qualifier: undefined,
      advanced: {
        queries: "any",
        translatedBy: "agent",
        origin: "machine",
        machineTranslated: "translation_job",
        excludeLabelMode: "exclude_any",
        excludeLabelIds: ["legal"],
      },
    });
    expect(on(filters)).toEqual({
      status: ["needs_review"],
      has_issues: [ANY_VALUE],
      translated_by: ["agent"],
      origin: ["machine"],
      machine_translated: ["translation_job"],
      excluded_labels: ["legal"],
    });
    expect(countQueueFilterFields(filters)).toBe(6);
  });

  it("holds the same filters in one form, whatever order they were chosen in", () => {
    const picks: [ContentEditorQueueFilterField, string][] = [
      ["visibility", "hidden"],
      ["origin", "human"],
      ["qa_issues", "spelling"],
      ["has_issues", "context_request"],
    ];
    const filters = choose(...picks);
    expect(filters).toEqual({
      filter: "has_issues",
      qualifier: "context_request",
      advanced: {
        origin: "human",
        qaIssues: "with",
        qaIssueType: "spelling",
        visibility: "hidden",
      },
    });
    expect(choose(...picks.toReversed())).toEqual(filters);
    expect(normalizeQueueFilters(filters)).toEqual(filters);
    // Another quick filter in the address, as a link from before may have it.
    expect(
      normalizeQueueFilters({
        filter: "hidden",
        advanced: { ...filters.advanced, visibility: undefined, queries: "context_request" },
      }),
    ).toEqual(filters);
  });

  it("gives the quick filter to the next field when a status is taken off", () => {
    const filters = choose(["status", "reviewed"], ["translated_by", "agent"]);
    expect(clearQueueFilterField(filters, "status")).toEqual({
      filter: "translated_by",
      qualifier: "agent",
      advanced: undefined,
    });
    expect(clearQueueFilterField(filters, "translated_by")).toMatchObject({ filter: "reviewed" });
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
    expect(week.advanced).toEqual({ addedFrom: "last_7_days" });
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
