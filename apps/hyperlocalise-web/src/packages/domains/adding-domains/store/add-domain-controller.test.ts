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
import { describe, expect, it, vi } from "vite-plus/test";

import type { AddDomainApi, LinkedDomain } from "../linked-domain";
import { AddDomainController, supportedMarketRecommendations } from "./add-domain-controller";
import { AddDomainStore } from "./add-domain-store";

const pending = {
  id: "ld_acme",
  domainKey: "acme.com",
  status: "pending_verification",
} as LinkedDomain;
const verified = { ...pending, status: "verified" } as LinkedDomain;

const markets = [
  { id: "france-fr", label: "French (France)", locale: "fr-FR" },
  { id: "germany-de", label: "German (Germany)", locale: "de-DE" },
];
const france = {
  marketId: "france-fr",
  organicCount: 12,
  organicEtv: 8,
  top10Count: 1,
  hasOrganicVisibility: true,
};

function setup(overrides: Partial<AddDomainApi> = {}) {
  const api = {
    createLinkedDomain: vi.fn(async () => ({ linkedDomain: pending })),
    recommendMarkets: vi.fn(async () => ({
      marketRecommendations: { candidates: [france], recommended: [france] },
    })),
    verifyLinkedDomain: vi.fn(async () => ({ linkedDomain: verified })),
    updateMarkets: vi.fn(async () => ({ linkedDomain: verified })),
    ...overrides,
  };
  const events = { onVerified: vi.fn(), onComplete: vi.fn() };
  const store = new AddDomainStore();
  const controller = new AddDomainController(store, {
    api,
    markets,
    isVerifiedAlready: (domain) => domain === "linked.com",
    ...events,
  });
  return { api, events, store, controller };
}

describe("AddDomainController", () => {
  it("claims a typed domain and asks to connect it", async () => {
    const { api, store, controller } = setup();
    store.setDomain(" https://ACME.com/ ");
    const claiming = controller.claim();
    expect(store.isPending).toBe(true);
    await claiming;

    expect(api.createLinkedDomain).toHaveBeenCalledWith({ domain: "acme.com", marketIds: [] });
    expect(store).toMatchObject({ step: "connect", domain: "acme.com", isPending: false });
  });

  it("claims the domain of a link without checking what is typed", async () => {
    const { api, store, controller } = setup();
    store.start({ claimDomainSlug: "acme-com" });
    await controller.claim();

    expect(api.createLinkedDomain).toHaveBeenCalledWith({ domainSlug: "acme-com", marketIds: [] });
  });

  it.each([
    ["acme", "invalidDomain"],
    ["linked.com", "duplicateDomain"],
  ])("refuses %s without a request", async (domain, code) => {
    const { api, store, controller } = setup();
    store.setDomain(domain);
    await controller.claim();

    expect(store.error).toEqual({ code });
    expect(api.createLinkedDomain).not.toHaveBeenCalled();
  });

  it("hands over a domain that is verified already", async () => {
    const { events, store, controller } = setup({
      createLinkedDomain: async () => ({ linkedDomain: verified }),
    });
    store.setDomain("acme.com");
    await controller.claim();

    expect(events.onVerified).toHaveBeenCalledWith(verified);
    expect(store.isPending).toBe(false);
  });

  it("suggests markets among every supported one", async () => {
    const { store, controller } = setup();
    store.start({ step: "connect", linkedDomain: pending });
    await controller.recommendMarkets();

    expect(store.step).toBe("markets");
    expect(store.selectedMarketIds).toEqual(["france-fr"]);
    expect(store.recommendations).toHaveLength(supportedMarketRecommendations(markets).length);
    expect(store.recommendations).toContainEqual(france);
  });

  it("goes on to the markets when suggestions fail, and says why", async () => {
    const { store, controller } = setup({
      recommendMarkets: () => Promise.reject(new Error("No data")),
    });
    store.start({ step: "connect", linkedDomain: pending });
    await controller.recommendMarkets();

    expect(store).toMatchObject({
      step: "markets",
      isPending: false,
      error: { code: "recommendationsError", reason: "No data" },
    });
    expect(store.recommendations.length).toBeGreaterThan(0);
  });

  it.each([
    ["create", { createProject: true }],
    ["unassigned", { createProject: false }],
    ["existing", { projectId: "project_acme" }],
  ] as const)("links the domain with project mode %s", async (mode, project) => {
    const { api, events, store, controller } = setup();
    store.start({ linkedDomain: pending, selectedMarketIds: ["france-fr"] });
    store.setProject(mode, mode === "existing" ? "project_acme" : undefined);
    await controller.link();

    expect(api.verifyLinkedDomain).toHaveBeenCalledWith("ld_acme", {
      method: "dns_txt",
      marketIds: ["france-fr"],
      ...project,
    });
    expect(events.onComplete).toHaveBeenCalledWith(verified);
  });

  it("asks for a market before it links", async () => {
    const { api, store, controller } = setup();
    store.start({ linkedDomain: pending });
    await controller.link();
    expect(store.error).toEqual({ code: "marketSelectionRequired" });
    expect(api.verifyLinkedDomain).not.toHaveBeenCalled();
  });

  it("says why the domain can't be added", async () => {
    const { events, store, controller } = setup({
      verifyLinkedDomain: () => Promise.reject(new Error("No TXT record")),
    });
    store.start({ linkedDomain: pending, selectedMarketIds: ["france-fr"] });
    await controller.link();

    expect(store.error).toEqual({ code: "addError", reason: "No TXT record" });
    expect(events.onComplete).not.toHaveBeenCalled();
  });

  it("stays open when saving locales fails", async () => {
    const { events, store, controller } = setup({
      updateMarkets: () => Promise.reject(new Error("Offline")),
    });
    store.start({ linkedDomain: verified, selectedMarketIds: ["france-fr"] });
    await controller.saveMarkets();

    expect(store.error).toEqual({ code: "saveMarketsError", reason: "Offline" });
    expect(store.isPending).toBe(false);
    expect(events.onComplete).not.toHaveBeenCalled();
  });
});
