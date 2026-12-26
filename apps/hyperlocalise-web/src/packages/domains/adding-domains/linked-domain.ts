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
/** How the owner proves that they own a domain. */
export type DomainVerificationMethod = "dns_txt" | "html_file" | "meta_tag";

/** What setting up a domain needs to know about it. */
export type LinkedDomain = {
  id: string;
  domainKey: string;
  status: "pending_verification" | "verified" | "failed" | "revoked";
  marketIds: string[];
  /** Set when someone audited the domain before linking it. */
  localisationAuditId: string | null;
  challenges: {
    dnsTxt: { host: string; value: string };
    htmlFile: { path: string; body: string };
    metaTag: { html: string };
  };
};

/** A country and language that research can cover. */
export type DomainMarket = {
  id: string;
  label: string;
  /** The language and the country, which gives its flag. */
  locale: string;
};

/** What the research found for a domain in one market. */
export type MarketRecommendation = {
  marketId: string;
  organicCount: number;
  organicEtv: number;
  top10Count: number;
  hasOrganicVisibility: boolean;
};

type LinkedDomainAnswer = { linkedDomain: LinkedDomain };

/** The requests of the dialog, which the app sends. */
export type AddDomainApi = {
  createLinkedDomain: (
    input: ({ domainSlug: string } | { domain: string }) & { marketIds: string[] },
  ) => Promise<LinkedDomainAnswer>;
  recommendMarkets: (
    linkedDomainId: string,
    input: { method: DomainVerificationMethod },
  ) => Promise<{
    marketRecommendations: {
      candidates?: MarketRecommendation[] | null;
      recommended?: { marketId: string }[] | null;
    };
  }>;
  verifyLinkedDomain: (
    linkedDomainId: string,
    input: {
      method: DomainVerificationMethod;
      projectId?: string;
      createProject?: boolean;
      marketIds: string[];
    },
  ) => Promise<LinkedDomainAnswer>;
  updateMarkets: (
    linkedDomainId: string,
    input: { marketIds: string[] },
  ) => Promise<LinkedDomainAnswer>;
};
