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
import { normalizeOtaLocale, resolveOtaLocale } from "@/lib/ota/locale-delivery";
import type { CachePurge } from "@/packages/releases/changing-distributions/distribution-change";

/** What decides which locale an app gets. */
export type LocaleRules = { languages: string[]; languageMapping: Record<string, string> };

/** Which languages apps may load from a distribution, and which language each request gets. */
export type LanguageDelivery = {
  /** What apps get now, or null before the first release. */
  live: (LocaleRules & { sequence: number }) | null;
  /** What apps get after the next release, with the settings as saved. */
  next: LocaleRules;
  locales: {
    locale: string;
    /** Null when no name was set. */
    displayName: string | null;
    isEnabled: boolean;
    isInLiveRelease: boolean;
    /** False for a live locale that the next release drops. */
    isInNextRelease: boolean;
    /** Strings in the live release; null when it does not have the locale. */
    publishedStrings: number | null;
  }[];
  mappings: {
    alias: string;
    target: string;
    /** `unmatched`: the target is no longer in the distribution, which blocks the next release. */
    status: "live" | "pending" | "unmatched";
    isTargetEnabled: boolean;
    /** The project export code this rule overrides. */
    overridesExportCode: { code: string; locale: string } | null;
  }[];
  /** Rules apps still follow until the next release removes them. */
  removedMappings: { alias: string; target: string }[];
  /** App locales that project export codes map, when no rule overrides them. */
  exportCodes: { code: string; locale: string }[];
};

export type LocaleChange = { enabled: boolean } | { displayName: string | null };

/** How a change of one language went. */
export type LocaleChangeResult = {
  /** False when the locale is not live yet, so the change waits for the next release. */
  appliedToLiveRelease: boolean;
  cachePurge: CachePurge;
};

/** A rule to save. `replaces` is the saved rule being edited; without it the rule is new. */
export type MappingRule = { alias: string; target: string; replaces?: string };

/** App locales that get `locale` now, and what each gets once it is off. */
export function requestsAffectedByTurningOff(delivery: LanguageDelivery, locale: string) {
  const rules =
    delivery.live && delivery.live.languages.includes(locale) ? delivery.live : delivery.next;
  const before = { languages: rules.languages, language_mapping: rules.languageMapping };
  const after = { ...before, languages: before.languages.filter((value) => value !== locale) };
  const requested = new Set([
    locale,
    // Apps often ask for the language alone, such as `fr` for `fr-FR`.
    normalizeOtaLocale(locale).split("-")[0]!,
    ...Object.entries(rules.languageMapping)
      .filter(([, target]) => target === locale)
      .map(([alias]) => alias),
  ]);
  return [...requested]
    .filter((request) => resolveOtaLocale(before, request).locale === locale)
    .map((request) => ({ requested: request, locale: resolveOtaLocale(after, request).locale }));
}
