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
  glossaryTermFlagsFromStatus,
  isBannedGlossaryTerm,
  normalizedGlossaryTermStatusFromStatus,
} from "@/lib/providers/contracts/glossary-term-status";
import { buildGlossaryTsQuery } from "@/lib/glossary/glossary";
import {
  concordanceSourceContainsTerm,
  pickPreferredTermForLocale,
  filterConcordanceTargetTerms,
} from "@/lib/glossary/native-glossary";
import type { NormalizedGlossaryConceptTerm } from "@/lib/providers/contracts/glossary-match";

describe("buildGlossaryTsQuery", () => {
  it("matches any source-text token when finding glossary candidates", () => {
    expect(buildGlossaryTsQuery("Login button")).toBe("Login:* | button:*");
  });

  it("adds singular candidates for plural source-text tokens", () => {
    expect(buildGlossaryTsQuery("refunds")).toBe("refunds:* | refund:*");
    expect(buildGlossaryTsQuery("REFUNDS")).toBe("REFUNDS:* | REFUND:*");
  });

  it("does not add a singular candidate for a short word ending in s", () => {
    expect(buildGlossaryTsQuery("news")).toBe("news:*");
  });
});

describe("glossaryTermFlagsFromStatus", () => {
  it("derives preferred and not-recommended from status only", () => {
    expect(glossaryTermFlagsFromStatus("preferred")).toEqual({
      preferred: true,
      notRecommended: false,
    });
    expect(glossaryTermFlagsFromStatus("not_recommended")).toEqual({
      preferred: false,
      notRecommended: true,
    });
    expect(glossaryTermFlagsFromStatus("admitted")).toEqual({
      preferred: false,
      notRecommended: false,
    });
  });

  it("maps normalizedGlossaryTermStatusFromStatus to runtime flags", () => {
    expect(normalizedGlossaryTermStatusFromStatus("not_recommended")).toEqual({
      forbidden: true,
      preferred: false,
    });
  });
});

describe("isBannedGlossaryTerm", () => {
  it.each([
    { status: "admitted", forbidden: true, banned: true },
    { status: "preferred", forbidden: true, banned: true },
    { status: "not_recommended", forbidden: false, banned: true },
    { status: "admitted", forbidden: false, banned: false },
    { status: null, forbidden: null, banned: false },
  ])("reads $status with forbidden $forbidden as $banned", ({ banned, ...term }) => {
    expect(isBannedGlossaryTerm(term)).toBe(banned);
  });
});

describe("pickPreferredTermForLocale", () => {
  const terms: NormalizedGlossaryConceptTerm[] = [
    { id: "1", locale: "fr", text: "draft term", status: "draft" },
    { id: "2", locale: "fr", text: "preferred term", status: "preferred" },
    { id: "3", locale: "fr", text: "admitted term", status: "admitted" },
  ];

  it("prefers preferred status, then admitted, then first available", () => {
    expect(pickPreferredTermForLocale(terms, "fr")?.text).toBe("preferred term");
    expect(
      pickPreferredTermForLocale(
        terms.filter((term) => term.status !== "preferred"),
        "fr",
      )?.text,
    ).toBe("admitted term");
  });

  it("never picks a forbidden term over a usable one, whatever its status", () => {
    const withForbidden = terms.map((term) =>
      term.status === "draft" ? term : { ...term, forbidden: true },
    );
    expect(pickPreferredTermForLocale(withForbidden, "fr")?.text).toBe("draft term");
  });

  it("falls back to a forbidden term when the locale has no other", () => {
    expect(
      pickPreferredTermForLocale(
        [{ id: "1", locale: "fr", text: "chariot", status: "admitted", forbidden: true }],
        "fr",
      )?.text,
    ).toBe("chariot");
  });
});

describe("filterConcordanceTargetTerms", () => {
  const terms: NormalizedGlossaryConceptTerm[] = [
    { id: "en", locale: "en", text: "Save" },
    { id: "fr", locale: "fr", text: "Enregistrer" },
    { id: "de", locale: "de", text: "Speichern" },
    { id: "ja", locale: "ja", text: "保存" },
  ];

  it("keeps only terms in the requested target locales", () => {
    expect(filterConcordanceTargetTerms(terms, ["fr"]).map((term) => term.locale)).toEqual(["fr"]);
    expect(filterConcordanceTargetTerms(terms, ["fr", "ja"]).map((term) => term.locale)).toEqual([
      "fr",
      "ja",
    ]);
  });

  it("returns no target terms when the query requests none", () => {
    expect(filterConcordanceTargetTerms(terms, [])).toEqual([]);
  });
});

describe("concordanceSourceContainsTerm", () => {
  it("does not match a term embedded in a hyphenated term", () => {
    expect(
      concordanceSourceContainsTerm("e-ticket", {
        sourceTerm: "ticket",
        caseSensitive: false,
      }),
    ).toBe(false);
  });

  it("matches a standalone term and a term inside a phrase", () => {
    expect(
      concordanceSourceContainsTerm("Book a ticket", {
        sourceTerm: "ticket",
        caseSensitive: false,
      }),
    ).toBe(true);
    expect(
      concordanceSourceContainsTerm("booking reference", {
        sourceTerm: "booking",
        caseSensitive: false,
      }),
    ).toBe(true);
    expect(
      concordanceSourceContainsTerm("Book a ticket", {
        sourceTerm: "booking",
        caseSensitive: false,
      }),
    ).toBe(true);
    expect(
      concordanceSourceContainsTerm("book xyz", {
        sourceTerm: "booking",
        caseSensitive: false,
      }),
    ).toBe(true);
    expect(
      concordanceSourceContainsTerm("Choose a nearby airport", {
        sourceTerm: "nearby airports",
        caseSensitive: false,
      }),
    ).toBe(true);
    expect(
      concordanceSourceContainsTerm("refunds", {
        sourceTerm: "refund",
        caseSensitive: false,
      }),
    ).toBe(true);
    expect(
      concordanceSourceContainsTerm("tickets", {
        sourceTerm: "ticket",
        caseSensitive: false,
      }),
    ).toBe(true);
  });

  it("does not match unsupported suffixes or gerund plurals", () => {
    expect(
      concordanceSourceContainsTerm("ticketing", {
        sourceTerm: "ticket",
        caseSensitive: false,
      }),
    ).toBe(false);
    expect(
      concordanceSourceContainsTerm("bookings", {
        sourceTerm: "booking",
        caseSensitive: false,
      }),
    ).toBe(false);
    expect(
      concordanceSourceContainsTerm("new", {
        sourceTerm: "news",
        caseSensitive: false,
      }),
    ).toBe(false);
    expect(
      concordanceSourceContainsTerm("news", {
        sourceTerm: "new",
        caseSensitive: false,
      }),
    ).toBe(false);
    expect(
      concordanceSourceContainsTerm("e-tickets", {
        sourceTerm: "e-ticket",
        caseSensitive: false,
      }),
    ).toBe(false);
  });

  it("matches hyphenated terms case-insensitively", () => {
    expect(
      concordanceSourceContainsTerm("E-TICKET", {
        sourceTerm: "e-ticket",
        caseSensitive: false,
      }),
    ).toBe(true);
  });

  it("preserves case-sensitive matching", () => {
    expect(
      concordanceSourceContainsTerm("E-TICKET", {
        sourceTerm: "e-ticket",
        caseSensitive: true,
      }),
    ).toBe(false);
    expect(
      concordanceSourceContainsTerm("e-ticket", {
        sourceTerm: "e-ticket",
        caseSensitive: true,
      }),
    ).toBe(true);
  });
});

describe("NativeGlossary.searchConcordance", () => {
  it("returns empty matches when source text produces no tsquery", async () => {
    const { NativeGlossary } = await import("@/lib/glossary/native-glossary");
    const glossary = new NativeGlossary({
      auth: {
        user: { workosUserId: "", localUserId: "", email: "" },
        organizations: [],
        organization: {
          workosOrganizationId: "",
          localOrganizationId: "org-1",
          name: "",
          membership: { role: "admin", accessSource: "workos_authoritative" },
        },
        activeOrganization: {
          workosOrganizationId: "",
          localOrganizationId: "org-1",
          name: "",
          membership: { role: "admin", accessSource: "workos_authoritative" },
        },
        membership: { role: "admin", accessSource: "workos_authoritative" },
        activeTeam: null,
        capabilities: [],
      },
      glossary: {
        id: "glossary-1",
        source: "native",
        sourceLocale: "en",
      } as never,
    });

    await expect(
      glossary.searchConcordance(
        {
          sourceLocale: "en",
          targetLocales: ["fr"],
          sourceText: "   ",
          limit: 10,
        },
        { organizationId: "org-1", projectId: "project-1" },
      ),
    ).resolves.toEqual([]);
  });
});
