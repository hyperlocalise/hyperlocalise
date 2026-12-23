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

import type { LinkedDomainPublic } from "@/lib/linked-domains/types";

import { AddDomainStore } from "./add-domain-store";

const linkedDomain = { id: "ld_acme", domainKey: "acme.com" } as LinkedDomainPublic;

describe("AddDomainStore", () => {
  it("starts over with only what it is given", () => {
    const store = new AddDomainStore();
    store.setDomain("stale.com");
    store.setProjectMode("existing");
    store.setProjectId("project_stale");
    store.fail({ code: "startError" });

    store.start({ step: "markets", linkedDomain, selectedMarketIds: ["france-fr"] });
    expect(store).toMatchObject({
      step: "markets",
      domain: "acme.com",
      projectMode: "create",
      projectId: "",
      selectedMarketIds: ["france-fr"],
      error: null,
    });
  });

  it("clears the error when an answer changes, and keeps it when a step does", () => {
    const store = new AddDomainStore();
    store.fail({ code: "invalidDomain" });
    store.goTo("project");
    expect(store.error).toEqual({ code: "invalidDomain" });

    store.setDomain("acme.com");
    expect(store.error).toBeNull();
  });

  it("needs a market, except for a claimed or an audited domain", () => {
    const store = new AddDomainStore();
    store.start({ linkedDomain });
    expect(store.needsMarket).toBe(true);
    store.toggleMarket("france-fr", true);
    store.toggleMarket("france-fr", true);
    expect(store.selectedMarketIds).toEqual(["france-fr"]);
    expect(store.needsMarket).toBe(false);

    store.start({ claimDomainSlug: "acme-com" });
    expect(store.needsMarket).toBe(false);
    store.start({ linkedDomain: { ...linkedDomain, localisationAuditId: "audit" } });
    expect(store.needsMarket).toBe(false);
  });
});
