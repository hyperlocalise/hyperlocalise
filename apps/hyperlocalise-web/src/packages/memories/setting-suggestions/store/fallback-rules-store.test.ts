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

import { FallbackRulesStore } from "./fallback-rules-store";

const french = { locales: ["fr-CA"], fallbackLocale: "fr-FR", enabled: true };
const german = { locales: ["de-AT", "de-CH"], fallbackLocale: "de-DE", enabled: true };

const readyRules = (store: FallbackRulesStore) => store.ready.map(({ key: _key, ...rule }) => rule);

describe("FallbackRulesStore", () => {
  it("finds what is wrong with a rule", () => {
    const store = new FallbackRulesStore([french]);
    store.addRule();
    const rule = () => store.rules[1]!;
    expect(store.problem(rule())).toBe("incomplete");
    store.updateRule(rule().key, { locales: ["fr-BE"], fallbackLocale: "fr-BE" });
    expect(store.problem(rule())).toBe("same");
    store.updateRule(rule().key, { locales: ["fr-BE", "fr-CA"], fallbackLocale: "fr-FR" });
    expect(store.problem(rule())).toBe("duplicate");
    store.updateRule(rule().key, { locales: ["fr-BE"] });
    expect(store.problem(rule())).toBeNull();
  });

  it("leaves a new rule out until it is right", () => {
    const store = new FallbackRulesStore([french]);
    store.addRule();
    expect(store.isDirty).toBe(false);
    store.updateRule(store.rules[1]!.key, { locales: ["fr-BE"] });
    expect(store.isDirty).toBe(true);
    expect(store.hasChangesToSave).toBe(false);
    store.updateRule(store.rules[1]!.key, { fallbackLocale: "fr-FR" });
    expect(store.hasChangesToSave).toBe(true);
    store.storeSaved(store.ready);
    expect(store.isDirty).toBe(false);
  });

  it("saves another rule while one has a problem", () => {
    const store = new FallbackRulesStore([french, german]);
    store.updateRule(store.rules[0]!.key, { locales: [] });
    expect(store.hasChangesToSave).toBe(false);
    store.updateRule(store.rules[1]!.key, { enabled: false });
    expect(readyRules(store)).toEqual([french, { ...german, enabled: false }]);
  });

  it("moves a language to another rule", () => {
    const store = new FallbackRulesStore([french, german]);
    store.updateRule(store.rules[0]!.key, { locales: [] });
    store.updateRule(store.rules[1]!.key, { locales: ["de-AT", "fr-CA"] });
    expect(readyRules(store)).toEqual([{ ...german, locales: ["de-AT", "fr-CA"] }]);
  });

  it("puts a removed rule back where it was", () => {
    const store = new FallbackRulesStore([french, german]);
    const rule = store.savedRule(store.rules[0]!.key)!;
    store.removeRule(rule.key);
    expect(readyRules(store)).toEqual([german]);
    store.putRule(rule, 0);
    expect(store.isDirty).toBe(false);
  });
});
