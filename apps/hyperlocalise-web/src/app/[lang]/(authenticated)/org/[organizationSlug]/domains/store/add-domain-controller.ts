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
import type { LinkedDomainVerificationMethod } from "@/lib/database/schema/linked-domains";
import { DOMAIN_RESEARCH_MARKETS } from "@/lib/domains/research-prototype";
import type { LinkedDomainPublic } from "@/lib/linked-domains/types";

import type { AddDomainMarketRecommendation, AddDomainStore } from "./add-domain-store";

const DOMAIN_PATTERN = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/;

type LinkedDomainAnswer = { linkedDomain: LinkedDomainPublic };

export type AddDomainApi = {
  createLinkedDomain: (
    input: ({ domainSlug: string } | { domain: string }) & { marketIds: string[] },
  ) => Promise<LinkedDomainAnswer>;
  recommendMarkets: (
    linkedDomainId: string,
    input: { method: LinkedDomainVerificationMethod },
  ) => Promise<{
    marketRecommendations: {
      candidates?: AddDomainMarketRecommendation[] | null;
      recommended?: { marketId: string }[] | null;
    };
  }>;
  verifyLinkedDomain: (
    linkedDomainId: string,
    input: {
      method: LinkedDomainVerificationMethod;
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

export type AddDomainPorts = {
  api: AddDomainApi;
  isVerifiedAlready: (domain: string) => boolean;
  /** The domain was verified before, so there is nothing left to set up. */
  onVerified: (domain: LinkedDomainPublic) => void;
  /** The domain is linked, or its locales are saved. */
  onComplete: (domain: LinkedDomainPublic) => void;
};

/** Every market the research supports, with the numbers of those that have any. */
export function supportedMarketRecommendations(
  candidates: readonly AddDomainMarketRecommendation[] = [],
): AddDomainMarketRecommendation[] {
  const byId = new Map(candidates.map((market) => [market.marketId, market]));
  return DOMAIN_RESEARCH_MARKETS.map(
    ({ id }) =>
      byId.get(id) ?? {
        marketId: id,
        organicCount: 0,
        organicEtv: 0,
        top10Count: 0,
        hasOrganicVisibility: false,
      },
  );
}

function normalizeDomain(domain: string) {
  return domain
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/\/$/, "");
}

function reasonOf(error: unknown) {
  return error instanceof Error ? error.message : undefined;
}

/** Runs the requests between the steps of linking a domain. */
export class AddDomainController {
  constructor(
    private readonly store: AddDomainStore,
    private ports: AddDomainPorts,
  ) {}

  configure(ports: AddDomainPorts) {
    this.ports = ports;
  }

  /** Claims the domain from the link, or the one that was typed. */
  async claim() {
    const { store } = this;
    const { api, isVerifiedAlready, onVerified } = this.ports;
    const domain = normalizeDomain(store.domain);
    if (!store.claimDomainSlug) {
      if (!DOMAIN_PATTERN.test(domain)) {
        store.fail({ code: "invalidDomain" });
        return;
      }
      if (isVerifiedAlready(domain)) {
        store.fail({ code: "duplicateDomain" });
        return;
      }
    }
    store.startRequest();
    try {
      const { linkedDomain } = await api.createLinkedDomain({
        ...(store.claimDomainSlug ? { domainSlug: store.claimDomainSlug } : { domain }),
        marketIds: [],
      });
      if (linkedDomain.status === "verified") {
        store.finishRequest();
        onVerified(linkedDomain);
        return;
      }
      store.connect(linkedDomain);
    } catch (error) {
      store.fail({ code: "startError", reason: reasonOf(error) });
    }
  }

  /** Loads the suggested markets. Without them, people choose from every market. */
  async recommendMarkets() {
    const { store } = this;
    if (!store.linkedDomain) return;
    store.startRequest();
    try {
      const { marketRecommendations } = await this.ports.api.recommendMarkets(
        store.linkedDomain.id,
        { method: store.method },
      );
      store.chooseMarkets(
        supportedMarketRecommendations(marketRecommendations.candidates ?? []),
        (marketRecommendations.recommended ?? []).map((market) => market.marketId),
      );
    } catch (error) {
      store.chooseMarkets(
        store.recommendations.length > 0 ? store.recommendations : supportedMarketRecommendations(),
        store.selectedMarketIds,
      );
      store.fail({ code: "recommendationsError", reason: reasonOf(error) });
    }
  }

  /** Saves the locales of a domain that is linked already. */
  saveMarkets() {
    return this.finish((api, linkedDomain) =>
      api.updateMarkets(linkedDomain.id, { marketIds: this.store.selectedMarketIds }),
    );
  }

  /** Verifies the domain and links it to the chosen project. */
  async link() {
    const { method, projectId, projectMode, selectedMarketIds: marketIds } = this.store;
    if (projectMode === "existing" && !projectId) {
      this.store.fail({ code: "selectProjectError" });
      return;
    }
    await this.finish((api, linkedDomain) =>
      api.verifyLinkedDomain(linkedDomain.id, {
        method,
        ...(projectMode === "existing"
          ? { projectId }
          : { createProject: projectMode === "create" }),
        marketIds,
      }),
    );
  }

  private async finish(
    request: (api: AddDomainApi, linkedDomain: LinkedDomainPublic) => Promise<LinkedDomainAnswer>,
  ) {
    const { store } = this;
    if (!store.linkedDomain) return;
    if (store.needsMarket) {
      store.fail({ code: "marketSelectionRequired" });
      return;
    }
    store.startRequest();
    try {
      const { linkedDomain } = await request(this.ports.api, store.linkedDomain);
      store.finishRequest();
      this.ports.onComplete(linkedDomain);
    } catch (error) {
      store.fail({ code: "saveMarketsError", reason: reasonOf(error) });
    }
  }
}
