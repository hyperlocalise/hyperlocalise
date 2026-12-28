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

import type { MemorySettings } from "../memory-settings";

import { MemorySettingsStore } from "./memory-settings-store";

const saved: MemorySettings = {
  suggestionMinScore: 50,
  draftPenalty: 0,
  autoAddFromProjects: true,
  provenanceVisibility: "workspace",
  localeFallbacks: [{ locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: true }],
};

describe("MemorySettingsStore", () => {
  it("sends only the settings that changed", () => {
    const store = new MemorySettingsStore(saved);
    expect(store.isDirty).toBe(false);
    store.setDraftPenaltyText("5");
    expect(store.changes).toEqual({ draftPenalty: 5 });
    store.setDraftPenaltyText("0");
    expect(store.isDirty).toBe(false);
    store.setProvenanceVisibility("managers");
    expect(store.changes).toEqual({ provenanceVisibility: "managers" });
    store.setProvenanceVisibility("workspace");
    expect(store.isDirty).toBe(false);
    store.updateRule(store.rules[0]!.key, { enabled: false });
    expect(store.changes).toEqual({
      localeFallbacks: [{ locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: false }],
    });
  });

  it.each(["", "49", "101", "75.5", "abc"])("refuses %j as the minimum match", (text) => {
    const store = new MemorySettingsStore(saved);
    store.setMinScoreText(text);
    expect(store.minScore).toBeNull();
    expect(store.isDirty).toBe(true);
    expect(store.readyToSave()).toBe(false);
  });

  it("finds what is wrong with a fallback rule", () => {
    const store = new MemorySettingsStore(saved);
    store.addRule();
    const rule = () => store.rules[1]!;
    expect(store.problem(rule())).toBe("incomplete");
    store.updateRule(rule().key, { locales: ["fr-BE"], fallbackLocale: "fr-BE" });
    expect(store.problem(rule())).toBe("same");
    store.updateRule(rule().key, { locales: ["fr-BE", "fr-CA"], fallbackLocale: "fr-FR" });
    expect(store.problem(rule())).toBe("duplicate");
    store.updateRule(rule().key, { locales: ["fr-BE"] });
    expect(store.readyToSave()).toBe(true);
    store.removeRule(rule().key);
    expect(store.isDirty).toBe(false);
  });
});
