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
import type { AddDomainApi, DomainMarket, LinkedDomain } from "./linked-domain";

export const storyMarkets: DomainMarket[] = [
  { id: "france-fr", label: "French (France)", locale: "fr-FR" },
  { id: "germany-de", label: "German (Germany)", locale: "de-DE" },
  { id: "japan-ja", label: "Japanese (Japan)", locale: "ja-JP" },
  { id: "spain-es", label: "Spanish (Spain)", locale: "es-ES" },
  { id: "italy-it", label: "Italian (Italy)", locale: "it-IT" },
];

export const storyPendingDomain: LinkedDomain = {
  id: "ld_acme",
  domainKey: "acme.com",
  marketIds: [],
  status: "pending_verification",
  localisationAuditId: null,
  challenges: {
    dnsTxt: { host: "_hyperlocalise-verify", value: "hyperlocalise-site-verification=acme" },
    htmlFile: {
      path: "/.well-known/hyperlocalise-verification.txt",
      body: "hyperlocalise-site-verification=acme",
    },
    metaTag: {
      html: '<meta name="hyperlocalise-site-verification" content="hyperlocalise-site-verification=acme" />',
    },
  },
};

export const storyVerifiedDomain: LinkedDomain = {
  ...storyPendingDomain,
  status: "verified",
  marketIds: ["france-fr"],
};

const france = {
  marketId: "france-fr",
  organicCount: 1200,
  organicEtv: 860,
  top10Count: 14,
  hasOrganicVisibility: true,
};

/** Answers like the server does for a new domain that ranks best in France. */
export function storyAddDomainApi(overrides: Partial<AddDomainApi> = {}): AddDomainApi {
  return {
    createLinkedDomain: async () => ({ linkedDomain: storyPendingDomain }),
    recommendMarkets: async () => ({
      marketRecommendations: {
        candidates: [
          france,
          {
            marketId: "germany-de",
            organicCount: 400,
            organicEtv: 210,
            top10Count: 3,
            hasOrganicVisibility: false,
          },
        ],
        recommended: [france],
      },
    }),
    verifyLinkedDomain: async () => ({ linkedDomain: storyVerifiedDomain }),
    updateMarkets: async (_id, { marketIds }) => ({
      linkedDomain: { ...storyVerifiedDomain, marketIds },
    }),
    ...overrides,
  };
}
