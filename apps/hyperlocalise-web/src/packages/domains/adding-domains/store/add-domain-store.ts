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
import { makeAutoObservable, observableRef } from "mobx";

import type {
  DomainVerificationMethod,
  LinkedDomain,
  MarketRecommendation,
} from "../linked-domain";

export type AddDomainStep = "details" | "connect" | "markets";
export type AddDomainProjectMode = "create" | "existing" | "unassigned";

export type AddDomainError = {
  code:
    | "invalidDomain"
    | "duplicateDomain"
    | "startError"
    | "recommendationsError"
    | "marketSelectionRequired"
    | "addError"
    | "saveMarketsError";
  /** What the server said, shown instead of the general message. */
  reason?: string;
};

export type AddDomainStart = {
  step?: AddDomainStep;
  /** Set when the dialog opens from a link that claims this domain. */
  claimDomainSlug?: string | null;
  linkedDomain?: LinkedDomain | null;
  recommendations?: MarketRecommendation[];
  selectedMarketIds?: string[];
};

/** The steps of linking a domain, or only its locales when the domain is linked already. */
export class AddDomainStore {
  step: AddDomainStep = "details";
  domain = "";
  claimDomainSlug: string | null = null;
  linkedDomain: LinkedDomain | null = null;
  projectMode: AddDomainProjectMode = "create";
  projectId = "";
  method: DomainVerificationMethod = "dns_txt";
  recommendations: MarketRecommendation[] = [];
  selectedMarketIds: string[] = [];
  isPending = false;
  error: AddDomainError | null = null;

  constructor() {
    makeAutoObservable(
      this,
      { linkedDomain: observableRef, recommendations: observableRef },
      { autoBind: true },
    );
  }

  /** A claimed or audited domain can be linked before any market is chosen. */
  get allowsEmptyMarkets() {
    return Boolean(this.claimDomainSlug || this.linkedDomain?.localisationAuditId);
  }

  get needsMarket() {
    return this.selectedMarketIds.length === 0 && !this.allowsEmptyMarkets;
  }

  start(input: AddDomainStart = {}) {
    this.step = input.step ?? "details";
    this.domain = input.linkedDomain?.domainKey ?? "";
    this.claimDomainSlug = input.claimDomainSlug ?? null;
    this.linkedDomain = input.linkedDomain ?? null;
    this.projectMode = "create";
    this.projectId = "";
    this.method = "dns_txt";
    this.recommendations = input.recommendations ?? [];
    this.selectedMarketIds = input.selectedMarketIds ?? [];
    this.isPending = false;
    this.error = null;
  }

  goTo(step: AddDomainStep) {
    this.step = step;
  }

  setDomain(domain: string) {
    this.domain = domain;
    this.claimDomainSlug = null;
    this.error = null;
  }

  setMethod(method: DomainVerificationMethod) {
    this.method = method;
    this.error = null;
  }

  /** Where the domain goes. An `existing` project comes with its ID. */
  setProject(mode: AddDomainProjectMode, projectId = "") {
    this.projectMode = mode;
    this.projectId = projectId;
    this.error = null;
  }

  toggleMarket(marketId: string, selected: boolean) {
    const others = this.selectedMarketIds.filter((id) => id !== marketId);
    this.selectedMarketIds = selected ? [...others, marketId] : others;
    this.error = null;
  }

  startRequest() {
    this.isPending = true;
    this.error = null;
  }

  finishRequest() {
    this.isPending = false;
  }

  fail(error: AddDomainError) {
    this.isPending = false;
    this.error = error;
  }

  /** The domain waits for its owner to prove that they own it. */
  connect(linkedDomain: LinkedDomain) {
    this.linkedDomain = linkedDomain;
    this.domain = linkedDomain.domainKey;
    this.step = "connect";
    this.isPending = false;
  }

  chooseMarkets(recommendations: MarketRecommendation[], selectedMarketIds: string[]) {
    this.recommendations = recommendations;
    this.selectedMarketIds = selectedMarketIds;
    this.step = "markets";
    this.isPending = false;
  }
}
