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

import { getResearchPrototypeCatalog } from "@/lib/domains/research-prototype";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";

import { domainResearchHref, resolveDomainResearch } from "./resolve-domain-research";

const catalog = getResearchPrototypeCatalog("hyperlocalise-com")!;

function linkedDomain(overrides: Partial<LinkedDomainPublic>) {
  return { status: "verified", marketIds: ["germany-de"], ...overrides } as LinkedDomainPublic;
}

describe("resolveDomainResearch", () => {
  it("shows the requested locale's research", () => {
    const localeId = catalog.domain.locales[0]!.id;
    const research = resolveDomainResearch({ catalog, requestedLocaleId: localeId });

    expect(research.domain?.domainKey).toBe(catalog.domain.domainKey);
    expect(research.locale?.id).toBe(localeId);
    expect(research.isVerified).toBe(true);
    expect(research.catalog?.keywords.length).toBeGreaterThan(0);
  });

  it("starts a locale empty when only other locales have research", () => {
    const research = resolveDomainResearch({ catalog, requestedLocaleId: "germany-de" });

    expect(research.domain).not.toBeNull();
    expect(research.locale?.id).toBe("germany-de");
    expect(research.catalog).toMatchObject({
      market: { id: "germany-de" },
      keywords: [],
      ranks: [],
      overviewKeywords: [],
    });
  });

  it("uses the linked domain's saved locales and status instead of the catalog's", () => {
    const research = resolveDomainResearch({
      catalog,
      linkedDomain: linkedDomain({ status: "pending" as LinkedDomainPublic["status"] }),
      requestedLocaleId: "france-fr",
    });

    expect(research.domain?.locales.map((locale) => locale.id)).toEqual(["germany-de"]);
    expect(research.locale?.id).toBe("germany-de");
    expect(research.isVerified).toBe(false);
  });

  it("has no locale when none is saved, and nothing before research loads", () => {
    expect(
      resolveDomainResearch({
        catalog,
        linkedDomain: linkedDomain({ marketIds: [] }),
        requestedLocaleId: "france-fr",
      }),
    ).toMatchObject({ locale: null, catalog: null, isVerified: true });
    expect(resolveDomainResearch({ catalog: null, requestedLocaleId: null })).toEqual({
      domain: null,
      locale: null,
      catalog: null,
      isVerified: false,
    });
  });
});

describe("domainResearchHref", () => {
  const page = {
    organizationSlug: "acme",
    linkedDomainId: "domain-1",
    surface: "keywords",
    search: "foo=bar&locale=france-fr",
  } as const;

  it("sets the locale and keeps other parameters", () => {
    expect(domainResearchHref({ ...page, localeId: "germany-de" })).toBe(
      "/org/acme/domains/domain-1/keywords?foo=bar&locale=germany-de",
    );
  });

  it("removes the locale", () => {
    expect(domainResearchHref({ ...page, localeId: null })).toBe(
      "/org/acme/domains/domain-1/keywords?foo=bar",
    );
    expect(domainResearchHref({ ...page, search: "", localeId: null })).toBe(
      "/org/acme/domains/domain-1/keywords",
    );
  });
});
