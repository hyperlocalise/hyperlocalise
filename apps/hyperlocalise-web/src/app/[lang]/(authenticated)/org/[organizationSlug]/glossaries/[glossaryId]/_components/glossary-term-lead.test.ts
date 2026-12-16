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

import { leadTermsForBulkStatus } from "./glossary-term-lead";

function term(id: string, locale: string, status: string, forbidden = false) {
  return { id, locale, status, forbidden };
}

describe("leadTermsForBulkStatus", () => {
  it("changes only the lead term and leaves a forbidden alternative alone", () => {
    const concepts = [
      {
        id: "sign-in",
        terms: [
          term("login", "en-US", "not_recommended", true),
          term("sign-in-en", "en-US", "preferred"),
          term("connexion", "fr-FR", "preferred"),
        ],
      },
    ];

    expect(leadTermsForBulkStatus(concepts, "en-US")).toEqual({
      terms: [{ conceptId: "sign-in", termId: "sign-in-en" }],
      skipped: 1,
    });
  });

  it("takes the first usable term when none is preferred", () => {
    const concepts = [
      {
        id: "cart",
        terms: [
          term("old", "en-US", "obsolete"),
          term("basket", "en-US", "admitted"),
          term("trolley", "en-US", "admitted"),
        ],
      },
    ];

    expect(leadTermsForBulkStatus(concepts, "en-US")).toEqual({
      terms: [{ conceptId: "cart", termId: "basket" }],
      skipped: 2,
    });
  });

  it("changes a concept's only term even when it is flagged, and skips concepts without one", () => {
    const concepts = [
      { id: "a", terms: [term("a-en", "en-US", "not_recommended", true)] },
      { id: "b", terms: [term("b-fr", "fr-FR", "preferred")] },
    ];

    expect(leadTermsForBulkStatus(concepts, "en-US")).toEqual({
      terms: [{ conceptId: "a", termId: "a-en" }],
      skipped: 0,
    });
  });
});
