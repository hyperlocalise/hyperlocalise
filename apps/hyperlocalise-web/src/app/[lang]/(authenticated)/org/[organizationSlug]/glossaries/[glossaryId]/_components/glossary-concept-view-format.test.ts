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

import { EMPTY_CONCEPT_FILTERS } from "../store/glossary-detail-page-store";
import { glossaryConceptViewFormat } from "./glossary-concept-view-format";

const format = glossaryConceptViewFormat(["en", "fr"]);
const nothing = {
  search: "",
  usageStatus: "",
  filters: EMPTY_CONCEPT_FILTERS,
  sort: "asc",
} as const;

describe("glossaryConceptViewFormat", () => {
  it("saves nothing for an unfiltered list, and reads back what it saved", () => {
    expect(format.write(nothing)).toEqual({});
    const state = {
      search: "cart",
      usageStatus: "deprecated",
      filters: { ...EMPTY_CONCEPT_FILTERS, locale: "fr", modified: "7d" },
      sort: "desc",
    } as const;
    const saved = format.write(state);
    expect(saved).toEqual({
      locale: "fr",
      modified: "7d",
      search: "cart",
      usageStatus: "deprecated",
      sort: "desc",
    });
    expect(format.read(saved)).toEqual(state);
  });

  it("ignores values the list doesn't know", () => {
    expect(format.read({ gender: "gone", modified: 7, usageStatus: "old", later: true })).toEqual(
      nothing,
    );
  });

  it("leaves out a view of a language that the glossary doesn't have", () => {
    expect(format.read({ locale: "ja" })).toBeNull();
  });
});
