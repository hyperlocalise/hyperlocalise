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

import type { HyperlabAudience } from "./audience";
import { emptyRuleGroup } from "./audience-criterion";
import { HyperlabAudienceStore } from "./audience-store";

const sampleAudience: HyperlabAudience = {
  id: "audience-1",
  name: "Pro customers",
  description: "Paid plans",
  criterion: {
    type: "attribute",
    name: "plan",
    match: "exact",
    value: "pro",
  },
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

describe("HyperlabAudienceStore", () => {
  it("hydrates from server data and tracks criterion edits", () => {
    const store = new HyperlabAudienceStore();
    store.applyServer(sampleAudience);

    expect(store.name).toBe("Pro customers");
    expect(store.isDirty).toBe(false);

    store.setName("Enterprise customers");
    expect(store.isDirty).toBe(true);

    store.markSaved(store.currentDraft, sampleAudience);
    expect(store.isDirty).toBe(false);
  });

  it("starts a new audience with one empty rule and nothing to save", () => {
    const store = new HyperlabAudienceStore();
    store.startNew();
    expect(store.group.type).toBe("and");
    expect(store.group.rules).toHaveLength(1);
    expect(store.isDirty).toBe(false);
  });

  it("resets cleanly", () => {
    const store = new HyperlabAudienceStore();
    store.applyServer(sampleAudience);
    store.clear();

    expect(store.name).toBe("");
    expect(JSON.stringify(store.group)).toBe(JSON.stringify(emptyRuleGroup()));
    expect(store.isDirty).toBe(false);
  });
});
