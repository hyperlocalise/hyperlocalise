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
import { CONTENT_EDITOR_SEARCH_MAX_LENGTH } from "@/packages/content-editor/filtering-strings/queue-filter";
import { describe, expect, it } from "vite-plus/test";

import {
  applyCatWorkspaceQueryParams,
  buildCatNavigationSearchParams,
  parseCatWorkspaceQueueFilterParam,
  parseCatWorkspaceQueueSortParam,
  parseCatWorkspaceSearchParam,
  clampContentEditorSearch,
} from "./content-editor-workspace-query-params";

describe("parseCatWorkspaceQueueFilterParam", () => {
  it("accepts known filters and rejects unknown values", () => {
    expect(parseCatWorkspaceQueueFilterParam("needs_review")).toBe("needs_review");
    expect(parseCatWorkspaceQueueFilterParam("qa_issues")).toBe("qa_issues");
    expect(parseCatWorkspaceQueueFilterParam("unsaved")).toBeUndefined();
    expect(parseCatWorkspaceQueueFilterParam("skipped")).toBeUndefined();
    expect(parseCatWorkspaceQueueFilterParam(undefined)).toBeUndefined();
  });
});

describe("parseCatWorkspaceQueueSortParam", () => {
  it("accepts all supported sort options and rejects unknown values", () => {
    expect(parseCatWorkspaceQueueSortParam("untranslated_first")).toBe("untranslated_first");
    expect(parseCatWorkspaceQueueSortParam("file_order")).toBe("file_order");
    expect(parseCatWorkspaceQueueSortParam("file_order_desc")).toBe("file_order_desc");
    expect(parseCatWorkspaceQueueSortParam("key_asc")).toBe("key_asc");
    expect(parseCatWorkspaceQueueSortParam("key_desc")).toBe("key_desc");
    expect(parseCatWorkspaceQueueSortParam("source_length_asc")).toBe("source_length_asc");
    expect(parseCatWorkspaceQueueSortParam("source_length_desc")).toBe("source_length_desc");
    expect(parseCatWorkspaceQueueSortParam("updated_desc")).toBe("updated_desc");
    expect(parseCatWorkspaceQueueSortParam("updated_asc")).toBe("updated_asc");
    expect(parseCatWorkspaceQueueSortParam("created_desc")).toBe("created_desc");
    expect(parseCatWorkspaceQueueSortParam("created_asc")).toBe("created_asc");
    expect(parseCatWorkspaceQueueSortParam("qa_issues_desc")).toBe("qa_issues_desc");
    expect(parseCatWorkspaceQueueSortParam("alpha")).toBeUndefined();
    expect(parseCatWorkspaceQueueSortParam(undefined)).toBeUndefined();
  });
});

describe("parseCatWorkspaceSearchParam", () => {
  it("trims search text", () => {
    expect(parseCatWorkspaceSearchParam("  hello  ")).toBe("hello");
    expect(parseCatWorkspaceSearchParam("   ")).toBe("");
  });
});

describe("applyCatWorkspaceQueryParams", () => {
  it("writes non-default filter and search, and clears defaults", () => {
    const params = new URLSearchParams("locale=vi&queueFilter=untranslated&search=old");
    const next = applyCatWorkspaceQueryParams(params, {
      queueFilter: "all",
      search: "",
    });
    expect(next.get("locale")).toBe("vi");
    expect(next.get("queueFilter")).toBeNull();
    expect(next.get("search")).toBeNull();

    const withValues = applyCatWorkspaceQueryParams(params, {
      queueFilter: "needs_review",
      queueSort: "untranslated_first",
      search: "checkout",
      queueFilterQualifier: "spelling",
    });
    expect(withValues.get("queueFilter")).toBe("needs_review");
    expect(withValues.get("queueSort")).toBe("untranslated_first");
    expect(withValues.get("search")).toBe("checkout");
    expect(withValues.get("queueFilterQualifier")).toBe("spelling");

    const withAdvanced = applyCatWorkspaceQueryParams(params, {
      queueFilter: "all",
      queueAdvanced: { stringType: "icu" },
      queueFilterQualifier: null,
    });
    expect(withAdvanced.get("queueFilter")).toBeNull();
    expect(withAdvanced.get("queueAdvanced")).toBe(JSON.stringify({ stringType: "icu" }));
    expect(withAdvanced.get("queueFilterQualifier")).toBeNull();

    const clearedSort = applyCatWorkspaceQueryParams(withValues, {
      queueSort: "file_order",
    });
    expect(clearedSort.get("queueSort")).toBeNull();
  });
});

describe("buildCatNavigationSearchParams", () => {
  it("preserves filter and search when only locale changes", () => {
    const next = buildCatNavigationSearchParams(
      "locale=fr&queueFilter=untranslated&search=save&sourcePath=a.json",
      { locale: "vi" },
    );
    expect(next.get("locale")).toBe("vi");
    expect(next.get("queueFilter")).toBe("untranslated");
    expect(next.get("search")).toBe("save");
    expect(next.get("sourcePath")).toBe("a.json");
  });

  it("preserves queue sort when only the file changes", () => {
    const next = buildCatNavigationSearchParams(
      "locale=fr&queueFilter=qa_issues&queueSort=untranslated_first&sourcePath=a.json&segment=hero.title",
      { sourcePath: "b.json", segment: null },
    );
    expect(next.get("sourcePath")).toBe("b.json");
    expect(next.get("queueFilter")).toBe("qa_issues");
    expect(next.get("queueSort")).toBe("untranslated_first");
    expect(next.get("segment")).toBeNull();
  });
});

describe("clampContentEditorSearch", () => {
  it("keeps a search within the limit as it is, trimmed", () => {
    expect(clampContentEditorSearch("  café  ")).toBe("café");
    expect(clampContentEditorSearch(null)).toBe("");
  });

  it("shortens a long search to the limit the server accepts", () => {
    const clamped = clampContentEditorSearch("a".repeat(500));
    expect(clamped).toBe("a".repeat(CONTENT_EDITOR_SEARCH_MAX_LENGTH));
  });

  it("never cuts an emoji in half", () => {
    const clamped = clampContentEditorSearch(`a${"🛒".repeat(200)}`);
    // "a" and 127 emoji are 255 units; half of the 128th emoji would make 256.
    expect(clamped).toBe(`a${"🛒".repeat(127)}`);
    expect(clamped.length).toBeLessThanOrEqual(CONTENT_EDITOR_SEARCH_MAX_LENGTH);
    expect(clamped.isWellFormed()).toBe(true);
  });

  it("shortens a search read from a link", () => {
    expect(parseCatWorkspaceSearchParam("é".repeat(300))).toBe(
      "é".repeat(CONTENT_EDITOR_SEARCH_MAX_LENGTH),
    );
  });
});
