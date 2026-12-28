// @vitest-environment happy-dom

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

import { create } from "@bufbuild/protobuf";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vite-plus/test";

import { GlossaryConceptSchema, LanguageResourcesSchema } from "./gen/harmonia/v1/entities_pb";
import type { ScopeStatus, ScopeView } from "./harmonia-client";
import { emptyCache } from "./replica";
import { useSyncedLanguage } from "./use-synced-language";

const feed = vi.hoisted(() => ({
  isOn: true,
  listeners: new Set<(view: unknown) => void>(),
}));
vi.mock("./harmonia-provider", () => {
  const reads = {
    subscribeToLanguage: (_: string, __: string, listener: (view: unknown) => void) => {
      feed.listeners.add(listener);
      return () => feed.listeners.delete(listener);
    },
  };
  return { useHarmoniaReads: () => (feed.isOn ? reads : null) };
});

const cart = (target: string) =>
  create(GlossaryConceptSchema, {
    id: "concept",
    sources: [{ id: "term", term: "cart" }],
    targets: [{ term: target }],
  });
const resources = (glossaryTooLarge = false) =>
  create(LanguageResourcesSchema, {
    id: "fr",
    sourceLocale: "en",
    acceptedWords: ["Acme"],
    glossaryTooLarge,
  });
const rows = (concept = cart("panier"), row = resources()): Partial<ScopeView> => ({
  concepts: new Map([[concept.id, concept]]),
  languageResources: new Map([[row.id, row]]),
});

function publish(view: Partial<ScopeView>, status: ScopeStatus = "live") {
  act(() => {
    for (const listener of feed.listeners)
      listener({ ...emptyCache(), pending: [], status, ...view });
  });
}
const follow = (enabled = true) =>
  renderHook(() => useSyncedLanguage({ projectId: "project", locale: "fr", enabled })).result;
const text = { sourceLocale: "en", targetLocale: "fr", sourceText: "Your cart" };

let isOnline = true;
beforeEach(() => {
  isOnline = true;
  feed.isOn = true;
  feed.listeners.clear();
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => isOnline);
});
afterEach(() => void vi.restoreAllMocks());

describe("useSyncedLanguage", () => {
  it("leaves REST to answer without the flag, when closed to the person, or before it is live", () => {
    feed.isOn = false;
    expect(follow().current).toBeNull();
    feed.isOn = true;
    expect(follow(false).current).toBeNull();
    expect(feed.listeners.size).toBe(0);
    const language = follow();
    publish(rows(), "connecting");
    expect(language.current).toBeNull();
    publish({}, "live");
    expect(language.current).toBeNull();
  });

  it("gives a new lookup when a term changes, and keeps it when nothing did", () => {
    const language = follow();
    const first = rows();
    publish(first);
    expect(language.current?.acceptedWords).toEqual(["Acme"]);
    const before = language.current;
    expect(before?.lookupTerms(text)?.[0]?.target).toBe("panier");
    publish({ ...first, concepts: new Map(first.concepts) });
    expect(language.current).toBe(before);
    publish({
      ...first,
      concepts: rows(cart("chariot")).concepts,
    });
    expect(language.current?.lookupTerms).not.toBe(before?.lookupTerms);
    expect(language.current?.lookupTerms(text)?.[0]?.target).toBe("chariot");
  });

  it("keeps the lookup when only the words change", () => {
    const language = follow();
    const concepts = rows().concepts;
    publish({ ...rows(), concepts });
    const before = language.current?.lookupTerms;
    publish({ ...rows(), concepts });
    expect(language.current?.lookupTerms).toBe(before);
  });

  it("keeps the rows through a short break, and drops them in a long one", () => {
    const language = follow();
    const synced = rows();
    publish(synced);
    publish(synced, "connecting");
    expect(language.current).not.toBeNull();
    publish(synced, "unavailable");
    expect(language.current).toBeNull();
  });

  it("uses what an earlier visit kept while offline", () => {
    isOnline = false;
    const language = follow();
    publish(rows(), "connecting");
    expect(language.current?.lookupTerms(text)).toHaveLength(1);
  });

  it("sends other languages and glossaries too large to sync to REST", () => {
    const language = follow();
    publish(rows());
    expect(language.current?.lookupTerms({ ...text, sourceLocale: "de" })).toBeNull();
    expect(language.current?.lookupTerms({ ...text, targetLocale: "es" })).toBeNull();
    publish(rows(cart("panier"), resources(true)));
    const before = language.current?.lookupTerms;
    expect(before?.(text)).toBeNull();
    publish(rows(cart("panier"), resources(true)));
    expect(language.current?.lookupTerms, "a term changed").not.toBe(before);
    expect(language.current?.acceptedWords).toEqual(["Acme"]);
  });
});
