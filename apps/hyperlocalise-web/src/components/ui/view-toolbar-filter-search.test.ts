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

import { matchFilterQuery } from "./view-toolbar-filter-search";

const categories = [
  {
    id: "status",
    label: "Status",
    options: [
      { value: "review", label: "Needs review" },
      { value: "approved", label: "Approved" },
    ],
  },
  { id: "labels", label: "Labels", options: [{ value: "re", label: "Release notes" }] },
  { id: "reviewer", label: "Reviewer", options: [] },
];
const found = (query: string) =>
  matchFilterQuery(categories, query).map(({ category, option }) =>
    option ? `${category.label}: ${option.label}` : category.label,
  );

describe("matchFilterQuery", () => {
  it("finds fields and values, those that start with the query first", () => {
    expect(found(" RE ")).toEqual(["Labels: Release notes", "Reviewer", "Status: Needs review"]);
  });

  it("finds nothing for an empty or unknown query", () => {
    expect(found("  ")).toEqual([]);
    expect(found("zzz")).toEqual([]);
  });
});
