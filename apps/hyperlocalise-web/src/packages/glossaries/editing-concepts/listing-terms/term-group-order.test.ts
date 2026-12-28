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

import { compareTermGroupLocale, sortTermGroups } from "./term-group-order";

describe("compareTermGroupLocale", () => {
  it("ranks the source locale before other locales", () => {
    expect(compareTermGroupLocale("en-US", "fr-FR", "en-US")).toBeLessThan(0);
    expect(compareTermGroupLocale("fr-FR", "en-US", "en-US")).toBeGreaterThan(0);
  });

  it("sorts non-source locales alphabetically", () => {
    expect(compareTermGroupLocale("de-DE", "fr-FR", "en-US")).toBeLessThan(0);
  });
});

describe("sortTermGroups", () => {
  it("puts the source locale group first", () => {
    const groups = sortTermGroups(
      [
        {
          locale: "vi-VN",
          terms: [{ id: "3", locale: "vi-VN", status: "draft", term: "Đại lý" }],
        },
        {
          locale: "en-US",
          terms: [{ id: "1", locale: "en-US", status: "preferred", term: "Agency" }],
        },
        {
          locale: "de-DE",
          terms: [{ id: "2", locale: "de-DE", status: "draft", term: "Agentur" }],
        },
      ],
      "en-US",
    );

    expect(groups.map((group) => group.locale)).toEqual(["en-US", "de-DE", "vi-VN"]);
    expect(groups[0]?.terms.map((term) => term.id)).toEqual(["1"]);
  });

  it("does not mutate the input groups or terms", () => {
    const input = [
      {
        locale: "vi-VN",
        terms: [{ id: "2", locale: "vi-VN", status: "draft", term: "Đại lý" }],
      },
      {
        locale: "en-US",
        terms: [{ id: "1", locale: "en-US", status: "preferred", term: "Agency" }],
      },
    ];

    sortTermGroups(input, "en-US");

    expect(input.map((group) => group.locale)).toEqual(["vi-VN", "en-US"]);
    expect(input[0]?.terms.map((term) => term.id)).toEqual(["2"]);
  });

  it("preserves term order within each locale group", () => {
    const groups = sortTermGroups(
      [
        {
          locale: "en-US",
          terms: [
            { id: "3", locale: "en-US", status: "admitted", term: "Checkout" },
            { id: "1", locale: "en-US", status: "draft", term: "Agency" },
            { id: "2", locale: "en-US", status: "preferred", term: "Payment" },
          ],
        },
      ],
      "en-US",
    );

    expect(groups[0]?.terms.map((term) => term.id)).toEqual(["3", "1", "2"]);
  });
});
