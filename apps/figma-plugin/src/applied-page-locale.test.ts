import { describe, expect, it } from "vite-plus/test";

import {
  parseAppliedPageLocale,
  serializeAppliedPageLocale,
  shownLocaleByPage,
} from "./applied-page-locale";

describe("the language applied onto a page", () => {
  it("survives a round trip, and ignores damaged notes", () => {
    const applied = { projectId: "project_1", locale: "fr-FR" };
    expect(parseAppliedPageLocale(serializeAppliedPageLocale(applied))).toEqual(applied);
    expect(["", "{", "null", '{"locale":"fr-FR"}'].map(parseAppliedPageLocale)).toEqual([
      null,
      null,
      null,
      null,
    ]);
  });

  it("wins over this person's settings, for the same project only", () => {
    const pages = [
      { pageId: "1", appliedLocale: { projectId: "project_1", locale: "fr-FR" } },
      { pageId: "2", appliedLocale: { projectId: "project_2", locale: "fr-FR" } },
      { pageId: "3" },
    ];
    expect(shownLocaleByPage(pages, { "1": "en-US", "3": "de-DE" }, "project_1")).toEqual({
      "1": "fr-FR",
      "3": "de-DE",
    });
  });
});
