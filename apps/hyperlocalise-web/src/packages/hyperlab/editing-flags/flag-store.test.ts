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

import type { HyperlabFlag, HyperlabFlagConfig } from "./flag";
import { HyperlabFlagStore } from "./flag-store";

const sampleFlag: HyperlabFlag = {
  id: "flag-1",
  key: "checkout-cta",
  description: "Checkout CTA copy",
  kind: "config",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
};

const sampleConfig: HyperlabFlagConfig = {
  flagId: "flag-1",
  value: { label: "Buy now" },
};

describe("HyperlabFlagStore", () => {
  it("tracks dirty state for description and config text", () => {
    const store = new HyperlabFlagStore();
    store.applyServer(sampleFlag, sampleConfig);

    expect(store.isDirty).toBe(false);

    store.setDescription("Updated");
    expect(store.isDirty).toBe(true);

    store.markDescriptionSaved("Updated");
    expect(store.isDirty).toBe(false);

    store.setConfigText('{"label":"Updated"}');
    expect(store.isDirty).toBe(true);
  });

  it("keeps unsaved text through a refresh, and formats only valid JSON", () => {
    const store = new HyperlabFlagStore();
    store.applyServer(sampleFlag, sampleConfig);
    store.setConfigText('{"label":');
    store.formatConfig();
    store.applyServer({ ...sampleFlag, description: "From server" }, sampleConfig);

    expect(store.description).toBe("From server");
    expect(store.configText).toBe('{"label":');
    store.setConfigText('{"label":"New"}');
    store.formatConfig();
    expect(store.configText).toBe('{\n  "label": "New"\n}');
  });
});
