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
import { and, desc, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { OtaDistributionField } from "@/lib/database/schema/ota";
import type { OtaDistribution } from "@/lib/database/types";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import { recordOtaDistributionEvent } from "./distribution-events";
import {
  buildOtaLanguageMapping,
  checkOtaLocaleAlias,
  normalizeOtaLocale,
  OTA_MAX_DISPLAY_NAME_LENGTH,
  releaseLocales,
  type OtaLocaleAliasError,
} from "./locale-delivery";
import { lockDistribution } from "./release";
import { parseOtaFileEntries } from "./release-review";
import { loadOtaLanguageMapping } from "./snapshot";

/** What decides which locale an app gets; the part of the manifest `resolveOtaLocale` reads. */
export type OtaLocaleRules = { languages: string[]; languageMapping: Record<string, string> };

export type OtaDelivery = {
  /** What apps get now, or null before the first release. */
  live: (OtaLocaleRules & { sequence: number }) | null;
  /** What apps get after the next release, with the settings as saved. */
  next: OtaLocaleRules;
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

/** Everything the Delivery tab shows. Reads the live release's bodies to count its strings. */
export async function loadOtaDelivery(distribution: OtaDistribution): Promise<OtaDelivery> {
  const [[release], codesByLocale] = await Promise.all([
    distribution.revokedAt
      ? []
      : db
          .select({
            sequence: schema.otaReleases.sequence,
            manifest: schema.otaReleases.manifest,
            contents: schema.otaReleases.contents,
          })
          .from(schema.otaReleases)
          .where(
            and(
              eq(schema.otaReleases.distributionId, distribution.id),
              eq(schema.otaReleases.status, "success"),
            ),
          )
          .orderBy(desc(schema.otaReleases.sequence))
          .limit(1),
    loadOtaLanguageMapping(distribution.projectId, db),
  ]);
  const { disabledLocales, languageMapping: aliases, locales: nextLocales } = distribution;
  const liveLocales = release ? releaseLocales(release.manifest) : [];
  const liveMapping = release?.manifest.language_mapping ?? {};
  const nextMapping = buildOtaLanguageMapping({
    locales: nextLocales,
    exportCodes: codesByLocale,
    aliases,
  });
  const exportCodes = Object.entries(codesByLocale)
    .filter(([locale, code]) => nextLocales.includes(locale) && code !== locale)
    .map(([locale, code]) => ({ code, locale }));
  const aliasFor = (code: string) =>
    Object.keys(aliases).find((alias) => normalizeOtaLocale(alias) === normalizeOtaLocale(code));
  const nextKeys = new Set(Object.keys(nextMapping).map(normalizeOtaLocale));
  const removed = new Map<string, { alias: string; target: string }>();
  for (const [alias, target] of Object.entries(liveMapping)) {
    const key = normalizeOtaLocale(alias);
    if (!nextKeys.has(key) && !removed.has(key)) {
      removed.set(key, { alias, target });
    }
  }

  return {
    live: release
      ? {
          sequence: release.sequence,
          languages: release.manifest.languages,
          languageMapping: liveMapping,
        }
      : null,
    next: {
      languages: nextLocales.filter((locale) => !disabledLocales.includes(locale)),
      languageMapping: nextMapping,
    },
    locales: [...new Set([...nextLocales, ...liveLocales])].map((locale) => ({
      locale,
      displayName: distribution.localeDisplayNames[locale] ?? null,
      isEnabled: !disabledLocales.includes(locale),
      isInLiveRelease: liveLocales.includes(locale),
      isInNextRelease: nextLocales.includes(locale),
      publishedStrings:
        release && liveLocales.includes(locale)
          ? Object.values(release.contents[locale] ?? {}).reduce(
              (sum, body) => sum + parseOtaFileEntries(release.manifest.format, body).size,
              0,
            )
          : null,
    })),
    mappings: Object.entries(aliases)
      .map(([alias, target]) => ({
        alias,
        target,
        status: !nextLocales.includes(target)
          ? ("unmatched" as const)
          : liveMapping[alias] === target
            ? ("live" as const)
            : ("pending" as const),
        isTargetEnabled: !disabledLocales.includes(target),
        overridesExportCode:
          exportCodes.find(({ code }) => normalizeOtaLocale(code) === normalizeOtaLocale(alias)) ??
          null,
      }))
      .sort((left, right) => left.alias.localeCompare(right.alias)),
    removedMappings: [...removed.values()],
    exportCodes: exportCodes.filter(({ code }) => aliasFor(code) === undefined),
  };
}

export type OtaDeliveryError =
  | OtaLocaleAliasError
  | { code: "distribution_not_found" }
  | { code: "revoked" }
  | { code: "locale_not_found" }
  | { code: "invalid_display_name" }
  | { code: "mapping_not_found" };

type DeliveryPatch = Partial<Pick<OtaDistribution, "localeDisplayNames" | "languageMapping">>;

/** `changed` is false when the settings were already saved like this. */
export type OtaDeliveryChange = { distribution: OtaDistribution; changed: boolean };

/** Changes saved settings under the distribution's lock. No live file changes. */
async function updateDelivery(
  input: { distributionId: string; actorUserId: string; field: OtaDistributionField },
  change: (distribution: OtaDistribution) => Result<DeliveryPatch | null, OtaDeliveryError>,
): Promise<Result<OtaDeliveryChange, OtaDeliveryError>> {
  return db.transaction(async (tx) => {
    const locked = await lockDistribution(input.distributionId, tx);
    if (!locked) {
      return err({ code: "distribution_not_found" });
    }
    if (locked.revokedAt) {
      return err({ code: "revoked" });
    }
    const patch = change(locked);
    if (!patch.ok) {
      return patch;
    }
    // Saving the settings as they were is not a change worth listing.
    if (patch.value === null) {
      return ok({ distribution: locked, changed: false });
    }
    const [updated] = await tx
      .update(schema.otaDistributions)
      .set({ ...patch.value, updatedByUserId: input.actorUserId })
      .where(eq(schema.otaDistributions.id, locked.id))
      .returning();
    if (!updated) {
      throw new Error("The locked distribution was not updated.");
    }
    await recordOtaDistributionEvent(tx, {
      distribution: updated,
      kind: "updated",
      actorUserId: input.actorUserId,
      details: { changedFields: [input.field] },
    });
    return ok({ distribution: updated, changed: true });
  });
}

/** Sets a locale's display name; an empty one clears it. */
export async function setOtaLocaleDisplayName(input: {
  distributionId: string;
  locale: string;
  displayName: string | null;
  actorUserId: string;
}): Promise<Result<OtaDeliveryChange, OtaDeliveryError>> {
  const displayName = input.displayName?.trim() || null;
  if (displayName && displayName.length > OTA_MAX_DISPLAY_NAME_LENGTH) {
    return err({ code: "invalid_display_name" });
  }
  return updateDelivery({ ...input, field: "displayNames" }, (distribution) => {
    if (!distribution.locales.includes(input.locale)) {
      return err({ code: "locale_not_found" });
    }
    if ((distribution.localeDisplayNames[input.locale] ?? null) === displayName) {
      return ok(null);
    }
    const { [input.locale]: _previous, ...localeDisplayNames } = distribution.localeDisplayNames;
    if (displayName) {
      localeDisplayNames[input.locale] = displayName;
    }
    return ok({ localeDisplayNames });
  });
}

/** Adds a mapping rule, or changes the one `replaces` names. Apps follow it after a release. */
export async function saveOtaLocaleAlias(input: {
  distributionId: string;
  alias: string;
  target: string;
  replaces?: string;
  actorUserId: string;
}): Promise<Result<OtaDeliveryChange, OtaDeliveryError>> {
  const alias = input.alias.trim();
  return updateDelivery({ ...input, field: "languageMapping" }, (distribution) => {
    const languageMapping = { ...distribution.languageMapping };
    if (input.replaces !== undefined) {
      if (!Object.hasOwn(languageMapping, input.replaces)) {
        return err({ code: "mapping_not_found" });
      }
      delete languageMapping[input.replaces];
    }
    const problem = checkOtaLocaleAlias({
      alias,
      target: input.target,
      locales: distribution.locales,
      aliases: languageMapping,
    });
    if (problem) {
      return err(problem);
    }
    if (input.replaces === alias && distribution.languageMapping[alias] === input.target) {
      return ok(null);
    }
    languageMapping[alias] = input.target;
    return ok({ languageMapping });
  });
}

export async function deleteOtaLocaleAlias(input: {
  distributionId: string;
  alias: string;
  actorUserId: string;
}): Promise<Result<OtaDeliveryChange, OtaDeliveryError>> {
  return updateDelivery({ ...input, field: "languageMapping" }, (distribution) => {
    if (!Object.hasOwn(distribution.languageMapping, input.alias)) {
      return err({ code: "mapping_not_found" });
    }
    const { [input.alias]: _removed, ...languageMapping } = distribution.languageMapping;
    return ok({ languageMapping });
  });
}
