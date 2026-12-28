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
  queueFilterMatch,
  selectedQueueFilterValues,
  setCommentTextFilter,
  setMemoryMatchFilter,
  setQueueFilterMatch,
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

  it("keeps several statuses on together, in one order", () => {
    const filters = choose(["status", "reviewed"], ["status", "untranslated"]);
    expect(filters).toEqual({
      filter: "all",
      qualifier: undefined,
      advanced: { statuses: ["untranslated", "reviewed"] },
    });
    expect(choose(["status", "untranslated"], ["status", "reviewed"])).toEqual(filters);
    expect(on(filters)).toEqual({ status: ["untranslated", "reviewed"] });
    expect(countQueueFilterFields(filters)).toBe(1);
    expect(queueFilterMatch(filters)).toBeNull();
    expect(toggleQueueFilterValue(filters, "status", "reviewed")).toEqual({
      filter: "untranslated",
      qualifier: undefined,
      advanced: undefined,
    });
    expect(clearQueueFilterField(filters, "status")).toMatchObject({ filter: "all" });
  });

  it("has no other status beside the ones that only this browser knows", () => {
    const both = choose(["status", "untranslated"], ["status", "reviewed"]);
    expect(on(toggleQueueFilterValue(both, "status", "unsaved"))).toEqual({ status: ["unsaved"] });
    expect(on(choose(["status", "skipped"], ["status", "reviewed"]))).toEqual({
      status: ["reviewed"],
    });
  });

  it("matches any of the filters once there are two", () => {
    const two = choose(["status", "untranslated"], ["comments", "with"]);
    expect(queueFilterMatch(two)).toBe("all");
    const any = setQueueFilterMatch(two, "any");
    expect(any).toEqual({
      filter: "all",
      qualifier: undefined,
      advanced: { statuses: ["untranslated"], comments: "with", match: "any" },
    });
    expect(queueFilterMatch(any)).toBe("any");
    expect(on(any)).toEqual(on(two));
    expect(setQueueFilterMatch(any, "all")).toEqual(two);
    expect(normalizeQueueFilters(any)).toEqual(any);
    // A link that has one of them as the quick filter.
    expect(
      normalizeQueueFilters({
        filter: "untranslated",
        advanced: { comments: "with", match: "any" },
      }),
    ).toEqual(any);

    const three = toggleQueueFilterValue(any, "qa_issues", ANY_VALUE);
    expect(queueFilterMatch(three)).toBe("any");
    // One filter left is the same filter, whatever the others matched by.
    expect(clearQueueFilterField(any, "comments")).toEqual(choose(["status", "untranslated"]));
  });

  it("has no choice of match for a status that only this browser knows", () => {
    const any = setQueueFilterMatch(
      choose(["status", "untranslated"], ["comments", "with"]),
      "any",
    );
    const unsaved = toggleQueueFilterValue(any, "status", "unsaved");
    expect(queueFilterMatch(unsaved)).toBeNull();
    expect(unsaved).toEqual({
      filter: "unsaved",
      qualifier: undefined,
      advanced: { comments: "with" },
    });
  });

  it("does not count how the search matches as a filter, and keeps it when filters are cleared", () => {
    const filters: ContentEditorQueueFilters = {
      filter: "hidden",
      advanced: { wholeWord: true, regex: true, jobId: "job_1" },
    };
    expect(countQueueFilterFields(filters)).toBe(1);
    expect(queueFilterMatch(filters)).toBeNull();
    expect(clearQueueFilters(filters).advanced).toEqual({
      wholeWord: true,
      regex: true,
      jobId: "job_1",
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
    expect(week.advanced).toEqual({ addedFrom: "last_7_days" });
    expect(on(week)).toEqual({ added: ["last_7_days"] });
    expect(on({ filter: "all", advanced: { addedTo: "2020-01-01" } })).toEqual({
      added: ["custom"],
    });
  });

  it("filters by repetitions and numbers, one value of each", () => {
    const filters = choose(
      ["repetitions", "repeated"],
      ["numbers", "only"],
      ["numbers", "not_only"],
    );
    expect(filters.advanced).toEqual({ repetitions: "repeated", numbers: "not_only" });
    expect(on(filters)).toEqual({ repetitions: ["repeated"], numbers: ["not_only"] });
    expect(countQueueFilterFields(filters)).toBe(2);
    expect(on(toggleQueueFilterValue(filters, "repetitions", "repeated"))).toEqual({
      numbers: ["not_only"],
    });
  });

  it("filters by inline tags, beside the labels people give a string", () => {
    const filters = choose(["labels", "checkout"], ["inline_tags", "with"]);
    expect(filters.advanced).toMatchObject({ includeLabelIds: ["checkout"], inlineTags: "with" });
    expect(on(filters)).toEqual({ labels: ["checkout"], inline_tags: ["with"] });
    expect(on(toggleQueueFilterValue(filters, "inline_tags", "without"))).toEqual({
      labels: ["checkout"],
      inline_tags: ["without"],
    });
  });

  it("filters by the score of a memory match, as one field", () => {
    const band = choose(["memory_match", "85-94"]);
    expect(band.advanced).toEqual({ memoryMatchFrom: 85, memoryMatchTo: 94 });
    expect(on(band)).toEqual({ memory_match: ["85-94"] });
    expect(countQueueFilterFields(band)).toBe(1);
    expect(toggleQueueFilterValue(band, "memory_match", "100").advanced).toEqual({
      memoryMatchFrom: 100,
      memoryMatchTo: 100,
    });
    expect(clearQueueFilterField(band, "memory_match").advanced).toBeUndefined();

    const typed = setMemoryMatchFilter(band, { from: 80 });
    expect(typed.advanced).toEqual({ memoryMatchFrom: 80 });
    expect(on(typed)).toEqual({ memory_match: ["custom"] });
    expect(on(setMemoryMatchFilter(typed, {}))).toEqual({});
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
