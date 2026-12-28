"use client";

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

import { useEffect, useMemo, useState } from "react";

import type { GlossaryConcept, LanguageResources } from "./gen/harmonia/v1/entities_pb";
import { useHarmoniaReads } from "./harmonia-provider";
import { createGlossaryLookup, type SyncedGlossaryTerm } from "./synced-glossary";

export type SyncedLanguage = {
  acceptedWords: string[];
  /** The entries of `acceptedWords` accepted only as written. */
  caseSensitiveWords: string[];
  /**
   * The terms in a string, for when REST cannot be reached: REST also knows each term's status and
   * the banned words. Null when the string is in other languages, or the project's glossaries are
   * too large to sync. It is a new function each time a term changes.
   */
  lookupTerms: (string: {
    sourceLocale: string;
    targetLocale: string;
    sourceText: string;
  }) => SyncedGlossaryTerm[] | null;
};

type Rows = { resources: LanguageResources; concepts: ReadonlyMap<string, GlossaryConcept> };

const hasSameConcepts = (a: Rows["concepts"], b: Rows["concepts"]) =>
  a.size === b.size && [...b].every(([id, concept]) => a.get(id) === concept);

/**
 * Follows the glossary terms and accepted words of a project in one locale. It is null while REST
 * has to answer: without live sync, for people it is closed to, and until the server has sent the
 * rows. What the browser kept from an earlier visit is used only offline.
 */
export function useSyncedLanguage({
  projectId,
  locale,
  enabled,
}: {
  projectId: string;
  locale: string;
  enabled: boolean;
}): SyncedLanguage | null {
  const reads = useHarmoniaReads();
  const [rows, setRows] = useState<Rows | null>(null);

  useEffect(() => {
    if (!reads || !enabled || !projectId || !locale) return;
    let wasLive = false;
    const unsubscribe = reads.subscribeToLanguage(projectId, locale, (view) => {
      if (view.status === "live") wasLive = true;
      // A short break in the connection keeps the rows, which were up to date just before it.
      const canUse =
        view.status === "live" || (wasLive && view.status === "connecting") || !navigator.onLine;
      const resources = canUse ? view.languageResources.get(locale) : undefined;
      setRows((current) => {
        if (!resources) return null;
        const isSame = current && hasSameConcepts(current.concepts, view.concepts);
        if (isSame && current.resources === resources) return current;
        return { resources, concepts: isSame ? current.concepts : view.concepts };
      });
    });
    return () => {
      unsubscribe();
      setRows(null);
    };
  }, [enabled, locale, projectId, reads]);

  const { resources, concepts } = rows ?? {};
  // Glossaries too large to sync send no terms: the server repeats the row when one changes.
  const changed = resources?.glossaryTooLarge ? resources : concepts;
  const sourceLocale = resources?.sourceLocale;
  const lookupTerms = useMemo<SyncedLanguage["lookupTerms"]>(() => {
    const lookup = changed instanceof Map ? createGlossaryLookup(changed.values()) : null;
    return (string) =>
      lookup && string.sourceLocale === sourceLocale && string.targetLocale === locale
        ? lookup(string.sourceText)
        : null;
  }, [changed, locale, sourceLocale]);

  return useMemo(
    () =>
      resources
        ? {
            acceptedWords: resources.acceptedWords,
            caseSensitiveWords: resources.caseSensitiveWords,
            lookupTerms,
          }
        : null,
    [lookupTerms, resources],
  );
}
