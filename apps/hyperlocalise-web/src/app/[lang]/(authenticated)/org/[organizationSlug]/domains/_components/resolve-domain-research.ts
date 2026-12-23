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
import {
  filterCatalogForLocale,
  researchLocalesForMarketIds,
  resolveDomainLocale,
  type DomainResearchCatalog,
  type DomainResearchDomain,
  type DomainResearchNavId,
} from "@/lib/domains/research-prototype";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";

import { buildDomainPath } from "@/components/app-shell/navigation-config";

/** The domain as linked now: its saved locales and status win over the research catalog's. */
function resolveDomain(
  catalog: DomainResearchCatalog | null,
  linkedDomain: LinkedDomainPublic | undefined,
): DomainResearchDomain | null {
  if (!catalog || !linkedDomain) {
    return catalog?.domain ?? null;
  }
  return {
    ...catalog.domain,
    locales: researchLocalesForMarketIds(linkedDomain.marketIds),
    status: linkedDomain.status === "verified" ? "verified" : "pending_verification",
  };
}

/** The locale's part of the catalog, or null when only other locales have research. */
function resolveLocaleCatalog(catalog: DomainResearchCatalog, localeId: string) {
  const filtered = filterCatalogForLocale(catalog, localeId);
  const hasFilteredData = filtered.keywords.length > 0 || filtered.ranks.length > 0;
  const hasUnfilteredData = catalog.keywords.length > 0 || catalog.ranks.length > 0;
  return !hasFilteredData && hasUnfilteredData ? null : filtered;
}

/** What the domain pages show, from the loaded research and the locale in the address. */
export function resolveDomainResearch({
  catalog,
  linkedDomain,
  requestedLocaleId,
}: {
  catalog: DomainResearchCatalog | null;
  linkedDomain?: LinkedDomainPublic;
  requestedLocaleId: string | null;
}) {
  const domain = resolveDomain(catalog, linkedDomain);
  const locale =
    domain && domain.locales.length > 0 ? resolveDomainLocale(domain, requestedLocaleId) : null;
  return {
    domain,
    locale,
    /** The part of the catalog for the locale. */
    catalog: catalog && locale ? resolveLocaleCatalog(catalog, locale.id) : null,
    isVerified: domain?.status === "verified",
  };
}

/** The address of a domain page in a locale, keeping its other parameters. */
export function domainResearchHref({
  organizationSlug,
  linkedDomainId,
  surface,
  search,
  localeId,
}: {
  organizationSlug: string;
  linkedDomainId: string;
  surface: DomainResearchNavId;
  search: string;
  localeId: string | null;
}) {
  const params = new URLSearchParams(search);
  if (localeId) {
    params.set("locale", localeId);
  } else {
    params.delete("locale");
  }
  const query = params.toString();
  const path = buildDomainPath(organizationSlug, linkedDomainId, surface);
  return query ? `${path}?${query}` : path;
}
