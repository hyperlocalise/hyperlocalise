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
import { createHash } from "node:crypto";

import { and, desc, eq, gt, isNull } from "drizzle-orm";

import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type {
  OtaManifestSnapshot,
  OtaPublicFormat,
  OtaReleaseChangeSummary,
  OtaReleaseContents,
} from "@/lib/database/schema/ota";
import type { OrganizationCdnDestination, OtaDistribution } from "@/lib/database/types";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { safeJsonParse } from "@/lib/primitives/safeJsonParse/safeJsonParse";

import { getCdnDestination } from "./destinations";
import {
  androidResourceName,
  decodeAndroidText,
  encodeRawAndroidText,
  isAndroidResourceFile,
  parseAndroidStrings,
} from "./android-strings";
import {
  buildOtaReleaseSnapshot,
  otaSnapshotContents,
  type OtaExclusionReason,
  type OtaReleaseSnapshot,
  type OtaSnapshotError,
} from "./snapshot";

/** Change rows a review carries; counts always cover every change. */
export const OTA_REVIEW_MAX_CHANGE_ROWS = 5000;

export type OtaReviewChangeKind = "added" | "updated" | "removed";

/**
 * Why a live key leaves a file. `lost_approval` keeps the key in the project but its translation
 * no longer ships (unapproved, emptied, or outdated under needs_review).
 */
export type OtaRemovalReason = "lost_approval" | "key_removed" | "file_removed" | "locale_removed";

export type OtaReviewChange = {
  locale: string;
  /** Export path with a leading slash, as the manifest lists it. */
  exportPath: string;
  key: string;
  keyId: string | null;
  change: OtaReviewChangeKind;
  before: string | null;
  after: string | null;
  removalReason: OtaRemovalReason | null;
  /** Set with `lost_approval`: why the translation no longer ships. */
  exclusionReason: OtaExclusionReason | null;
};

/** A key that has never been live in this file and stays out of this release. */
export type OtaReviewExclusion = {
  locale: string;
  exportPath: string;
  key: string;
  keyId: string;
  reason: OtaExclusionReason;
};

export type OtaReviewFile = {
  exportPath: string;
  /** Null for a live file the distribution no longer selects. */
  sourcePath: string | null;
  fileId: string | null;
  added: number;
  updated: number;
  removed: number;
};

export type OtaReviewLocale = {
  locale: string;
  isSource: boolean;
  /** Entries this locale ships across every file in the release. */
  publishedEntries: number;
  added: number;
  updated: number;
  removed: number;
  /** In the release with no entries in any file: apps get empty files for it. */
  empty: boolean;
  /** Empty in the release but has entries live: publishing removes every string apps have. */
  emptied: boolean;
  /** Live, but no longer in the distribution's locales. */
  removedFromRelease: boolean;
  /** Keys left out of this locale, live before or not, by why. */
  excluded: Record<OtaExclusionReason, number>;
};

export type OtaReviewBlocker =
  | "no_selection"
  | "no_changes"
  | "empty_release"
  /** Every locale in the release is turned off, so apps would get none. */
  | "no_enabled_locales"
  /** A mapping rule points to a locale the distribution no longer has. */
  | "mapping_target_removed";

export type OtaReviewExperiment = {
  experimentId: string;
  name: string;
  variantKey: string;
};

export type OtaReleaseReview = {
  /**
   * Identity of the proposed content and, from `prepareOtaRelease`, its destination. Publishing
   * with it fails once either moves on.
   */
  previewId: string;
  format: OtaPublicFormat;
  baseline: {
    releaseId: string;
    sequence: number;
    releasedAt: string;
    format: OtaPublicFormat;
  } | null;
  totals: {
    publishedFiles: number;
    publishedEntries: number;
    added: number;
    updated: number;
    removed: number;
    lostApproval: number;
    excludedNeverPublished: number;
  };
  files: OtaReviewFile[];
  locales: OtaReviewLocale[];
  changes: OtaReviewChange[];
  /** True when `changes` was cut at `OTA_REVIEW_MAX_CHANGE_ROWS`. */
  changesTruncated: boolean;
  exclusions: OtaReviewExclusion[];
  exclusionsTruncated: boolean;
  blockers: OtaReviewBlocker[];
  experiments: OtaReviewExperiment[];
};

export type OtaReviewBaseline = {
  releaseId: string;
  sequence: number;
  releasedAt: Date;
  manifest: OtaManifestSnapshot;
  contents: OtaReleaseContents;
  /** See `ota_releases.locales`. */
  locales?: string[] | null;
};

function withLeadingSlash(path: string) {
  return path.startsWith("/") ? path : `/${path}`;
}

function unescapeIosString(value: string): string {
  return value.replaceAll(/\\(["\\n])/g, (_match, char: string) => (char === "n" ? "\n" : char));
}

/**
 * Reads back a file `serializeOtaFile` wrote: wire key (the Android resource name for Android
 * bundles) to text. Unreadable bodies read as empty.
 */
export function parseOtaFileEntries(format: OtaPublicFormat, body: string): Map<string, string> {
  const entries = new Map<string, string>();
  switch (format) {
    case "android-xml":
      return parseAndroidStrings(body);
    case "ios-strings": {
      for (const match of body.matchAll(/^"((?:\\.|[^"\\])*)" = "((?:\\.|[^"\\])*)";$/gm)) {
        entries.set(unescapeIosString(match[1] ?? ""), unescapeIosString(match[2] ?? ""));
      }
      return entries;
    }
    default: {
      const parsed = safeJsonParse(body);
      if (!parsed.ok) {
        return entries;
      }
      const object = parsed.value;
      if (object && typeof object === "object" && !Array.isArray(object)) {
        for (const [key, value] of Object.entries(object)) {
          if (typeof value === "string") {
            entries.set(key, value);
          }
        }
      }
      return entries;
    }
  }
}

/** The key a file in `format` writes for `key`. */
export function otaWireKey(format: OtaPublicFormat, key: string): string {
  return format === "android-xml" ? androidResourceName(key) : key;
}

/**
 * A stable identity for what a release delivers: format, files, locales, export codes and every
 * file body. The manifest timestamp is left out, so the same content always has the same id. So is
 * which locales are turned off: that changes for the live release without a new one. The order of
 * `locales` counts, because the SDKs fall back to the first locale of the same language.
 */
export function otaContentIdentity(
  manifest: Pick<OtaManifestSnapshot, "format" | "files" | "languages" | "language_mapping">,
  contents: OtaReleaseContents,
  /** Every locale of the release, turned off or not. Left out when none is turned off. */
  locales?: readonly string[] | null,
): string {
  const sortedContents = Object.keys(contents)
    .sort()
    .map((locale) => {
      const files = contents[locale] ?? {};
      return [
        locale,
        Object.keys(files)
          .sort()
          .map((path) => [path, files[path]]),
      ];
    });
  const languageMapping = Object.keys(manifest.language_mapping)
    .sort()
    .map((code) => [code, manifest.language_mapping[code]]);
  const canonical = JSON.stringify([
    manifest.format,
    manifest.files,
    locales ?? manifest.languages,
    languageMapping,
    sortedContents,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

export function otaSnapshotIdentity(snapshot: OtaReleaseSnapshot): string {
  return otaContentIdentity(snapshot.manifest, otaSnapshotContents(snapshot));
}

/** The destination settings that decide where a release's files go and which URL apps read. */
export type OtaDestinationSettings = Pick<
  OrganizationCdnDestination,
  "id" | "bucket" | "region" | "endpoint" | "usePathStyle" | "publicBaseUrl"
>;

/**
 * Identifies where a release goes: the hosted CDN, or a workspace destination as it is set up
 * now. Editing a destination's bucket, region, endpoint or public URL changes it; rotating its
 * keys does not, since the files land in the same place.
 */
export function otaDestinationFingerprint(
  destinationId: string | null,
  destination: OtaDestinationSettings | null,
): string {
  if (!destinationId) {
    return "hosted";
  }
  if (!destination) {
    return JSON.stringify(["missing", destinationId]);
  }
  return JSON.stringify([
    destination.id,
    destination.bucket,
    destination.region,
    destination.endpoint,
    destination.usePathStyle,
    destination.publicBaseUrl,
  ]);
}

/**
 * What a reviewer approves: the content and where it goes. A release is checked against this id,
 * so a change to the content, the settings or the destination after the review sends the
 * reviewer back to a fresh comparison.
 */
export function otaReleasePreviewId(
  contentIdentity: string,
  destinationFingerprint: string,
): string {
  return createHash("sha256")
    .update(JSON.stringify([contentIdentity, destinationFingerprint]))
    .digest("hex");
}

/**
 * Compares the proposed snapshot with the live release, key by key. With no baseline (first
 * release) everything the snapshot ships is added.
 */
export function diffOtaRelease(input: {
  proposed: OtaReleaseSnapshot;
  baseline: OtaReviewBaseline | null;
  sourceLocale: string | null;
  /** False when the distribution has no files or locales selected. */
  hasSelection: boolean;
  /** Locales turned off for apps. */
  disabledLocales?: readonly string[];
  /** The distribution's mapping rules, app locale to locale. */
  aliases?: Readonly<Record<string, string>>;
  experiments?: OtaReviewExperiment[];
}): OtaReleaseReview {
  const { proposed, baseline } = input;
  const format = proposed.manifest.format;
  const baselineFormat = baseline?.manifest.format ?? format;
  const canonicalSource = input.sourceLocale
    ? (canonicalizeLocale(input.sourceLocale) ?? input.sourceLocale)
    : null;
  const proposedLocales = new Set(proposed.manifest.languages);
  const proposedFiles = new Set(proposed.manifest.files);

  const changes: OtaReviewChange[] = [];
  const exclusions: OtaReviewExclusion[] = [];
  let lostApproval = 0;
  let excludedNeverPublished = 0;

  const fileStats = new Map<string, OtaReviewFile>();
  const localeStats = new Map<string, OtaReviewLocale>();
  function fileStat(exportPath: string) {
    let stat = fileStats.get(exportPath);
    if (!stat) {
      stat = { exportPath, sourcePath: null, fileId: null, added: 0, updated: 0, removed: 0 };
      fileStats.set(exportPath, stat);
    }
    return stat;
  }
  function localeStat(locale: string) {
    let stat = localeStats.get(locale);
    if (!stat) {
      stat = {
        locale,
        isSource: locale === canonicalSource,
        publishedEntries: 0,
        added: 0,
        updated: 0,
        removed: 0,
        empty: false,
        emptied: false,
        removedFromRelease: !proposedLocales.has(locale),
        excluded: {
          untranslated: 0,
          not_approved: 0,
          waiting_for_reviews: 0,
          source_outdated: 0,
        },
      };
      localeStats.set(locale, stat);
    }
    return stat;
  }
  function record(change: OtaReviewChange) {
    fileStat(change.exportPath)[change.change] += 1;
    localeStat(change.locale)[change.change] += 1;
    if (change.removalReason === "lost_approval") {
      lostApproval += 1;
    }
    changes.push(change);
  }

  for (const locale of proposed.manifest.languages) {
    localeStat(locale);
  }
  for (const exportPath of proposed.manifest.files) {
    fileStat(exportPath);
  }

  // Live strings per locale across every live file, including files the release drops, so a
  // locale that keeps no strings counts as emptied even when its strings were in a dropped file.
  const baselineLiveEntries = new Map<string, number>();
  for (const [locale, files] of Object.entries(baseline?.contents ?? {})) {
    for (const body of Object.values(files)) {
      baselineLiveEntries.set(
        locale,
        (baselineLiveEntries.get(locale) ?? 0) + parseOtaFileEntries(baselineFormat, body).size,
      );
    }
  }

  const seen = new Set<string>();
  for (const file of proposed.entries) {
    const slot = `${file.locale}\0${file.exportPath}`;
    seen.add(slot);
    const stat = fileStat(file.exportPath);
    stat.sourcePath = file.sourcePath;
    stat.fileId = file.fileId;
    const locale = localeStat(file.locale);
    locale.publishedEntries += file.entries.length;
    for (const { reason } of file.excluded) {
      locale.excluded[reason] += 1;
    }

    const liveBody = baseline?.contents[file.locale]?.[file.exportPath.replace(/^\//, "")];
    const live: Map<string, string> =
      liveBody === undefined ? new Map() : parseOtaFileEntries(baselineFormat, liveBody);

    // Texts of an Android file are saved as resource values, such as `Don\'t`. The live file reads
    // back as people see it, so the new text is shown and compared the same way.
    const isResourceValue = format === "android-xml" && isAndroidResourceFile(file.sourcePath);
    const shownText = (text: string) =>
      isResourceValue ? decodeAndroidText(encodeRawAndroidText(text)) : text;

    // Each live entry matches at most one key, shipped or excluded. An Android file keeps only
    // resource names, and two keys can share one (`a.b` and `a_b`) once the format moves away
    // from Android, so the name alone cannot say which key a live entry was. Matches are tried
    // in passes: a key whose text the live entry already has, then the exact key, then the
    // Android name. Each key is still compared on its own.
    const keyed = [
      ...file.entries.map((entry) => ({
        kind: "entry" as const,
        key: entry.key,
        entry: { ...entry, text: shownText(entry.text) },
      })),
      ...file.excluded.map((exclusion) => ({
        kind: "excluded" as const,
        key: exclusion.key,
        exclusion,
      })),
    ];
    const liveKeyFor = new Map<(typeof keyed)[number], string>();
    const matched = new Set<string>();
    const candidatesOf = (key: string) => [key, otaWireKey(baselineFormat, key)];
    const passes: Array<(item: (typeof keyed)[number]) => string[]> = [
      (item) =>
        item.kind === "entry"
          ? candidatesOf(item.key).filter((candidate) => live.get(candidate) === item.entry.text)
          : [],
      (item) => [item.key],
      (item) => [otaWireKey(baselineFormat, item.key)],
    ];
    for (const candidatesFor of passes) {
      for (const item of keyed) {
        if (liveKeyFor.has(item)) {
          continue;
        }
        const candidate = candidatesFor(item).find(
          (value) => live.has(value) && !matched.has(value),
        );
        if (candidate !== undefined) {
          matched.add(candidate);
          liveKeyFor.set(item, candidate);
        }
      }
    }

    const exclusionByLiveKey = new Map<string, (typeof file.excluded)[number]>();
    for (const item of keyed) {
      const liveKey = liveKeyFor.get(item) ?? null;
      if (item.kind === "excluded") {
        if (liveKey === null) {
          excludedNeverPublished += 1;
          exclusions.push({
            locale: file.locale,
            exportPath: file.exportPath,
            key: item.exclusion.key,
            keyId: item.exclusion.keyId,
            reason: item.exclusion.reason,
          });
        } else {
          exclusionByLiveKey.set(liveKey, item.exclusion);
        }
        continue;
      }
      const { entry } = item;
      const before = liveKey === null ? undefined : live.get(liveKey);
      if (before === undefined) {
        record({
          locale: file.locale,
          exportPath: file.exportPath,
          key: entry.key,
          keyId: entry.keyId,
          change: "added",
          before: null,
          after: entry.text,
          removalReason: null,
          exclusionReason: null,
        });
      } else if (before !== entry.text) {
        record({
          locale: file.locale,
          exportPath: file.exportPath,
          key: entry.key,
          keyId: entry.keyId,
          change: "updated",
          before,
          after: entry.text,
          removalReason: null,
          exclusionReason: null,
        });
      }
    }

    // A live entry no shipped key took is removed; an excluded key that took it lost approval.
    for (const [liveKey, before] of live) {
      const exclusion = exclusionByLiveKey.get(liveKey);
      if (matched.has(liveKey) && !exclusion) {
        continue;
      }
      record({
        locale: file.locale,
        exportPath: file.exportPath,
        key: exclusion?.key ?? liveKey,
        keyId: exclusion?.keyId ?? null,
        change: "removed",
        before,
        after: null,
        removalReason: exclusion ? "lost_approval" : "key_removed",
        exclusionReason: exclusion?.reason ?? null,
      });
    }
  }

  // Live files the release no longer writes: a dropped file or locale removes every entry.
  for (const [locale, files] of Object.entries(baseline?.contents ?? {})) {
    for (const [path, body] of Object.entries(files)) {
      const exportPath = withLeadingSlash(path);
      if (seen.has(`${locale}\0${exportPath}`)) {
        continue;
      }
      const reason: OtaRemovalReason = !proposedLocales.has(locale)
        ? "locale_removed"
        : !proposedFiles.has(exportPath)
          ? "file_removed"
          : "key_removed";
      for (const [wireKey, before] of parseOtaFileEntries(baselineFormat, body)) {
        record({
          locale,
          exportPath,
          key: wireKey,
          keyId: null,
          change: "removed",
          before,
          after: null,
          removalReason: reason,
          exclusionReason: null,
        });
      }
    }
  }

  for (const stat of localeStats.values()) {
    if (stat.removedFromRelease) {
      continue;
    }
    stat.empty = stat.publishedEntries === 0;
    stat.emptied = stat.empty && (baselineLiveEntries.get(stat.locale) ?? 0) > 0;
  }

  const publishedEntries = proposed.entries.reduce((sum, file) => sum + file.entries.length, 0);
  const previewId = otaSnapshotIdentity(proposed);
  const blockers: OtaReviewBlocker[] = [];
  if (!input.hasSelection || proposed.manifest.files.length === 0) {
    blockers.push("no_selection");
  } else if (publishedEntries === 0) {
    blockers.push("empty_release");
  } else if (
    proposed.manifest.languages.every((locale) => input.disabledLocales?.includes(locale))
  ) {
    blockers.push("no_enabled_locales");
  } else if (Object.values(input.aliases ?? {}).some((target) => !proposedLocales.has(target))) {
    blockers.push("mapping_target_removed");
  } else if (
    baseline &&
    otaContentIdentity(baseline.manifest, baseline.contents, baseline.locales) === previewId
  ) {
    blockers.push("no_changes");
  }

  const totals = {
    publishedFiles: proposed.files.length,
    publishedEntries,
    added: changes.filter((change) => change.change === "added").length,
    updated: changes.filter((change) => change.change === "updated").length,
    removed: changes.filter((change) => change.change === "removed").length,
    lostApproval,
    excludedNeverPublished,
  };

  return {
    previewId,
    format,
    baseline: baseline
      ? {
          releaseId: baseline.releaseId,
          sequence: baseline.sequence,
          releasedAt: baseline.releasedAt.toISOString(),
          format: baseline.manifest.format,
        }
      : null,
    totals,
    files: [...fileStats.values()].sort((a, b) => a.exportPath.localeCompare(b.exportPath)),
    locales: [...localeStats.values()],
    changes: changes.slice(0, OTA_REVIEW_MAX_CHANGE_ROWS),
    changesTruncated: changes.length > OTA_REVIEW_MAX_CHANGE_ROWS,
    exclusions: exclusions.slice(0, OTA_REVIEW_MAX_CHANGE_ROWS),
    exclusionsTruncated: exclusions.length > OTA_REVIEW_MAX_CHANGE_ROWS,
    blockers,
    experiments: input.experiments ?? [],
  };
}

/** The counts a release list shows, from the whole comparison and not only its listed rows. */
export function otaReleaseChangeSummary(
  review: Pick<OtaReleaseReview, "totals" | "locales">,
): OtaReleaseChangeSummary {
  const { added, updated, removed } = review.totals;
  return {
    added,
    updated,
    removed,
    localesChanged: review.locales.filter(
      (locale) => locale.added + locale.updated + locale.removed > 0,
    ).length,
    localesTotal: review.locales.length,
  };
}

/** The latest successful release: what apps get now. */
export async function loadOtaReviewBaseline(
  distributionId: string,
  client: DatabaseClient = db,
): Promise<OtaReviewBaseline | null> {
  const [row] = await client
    .select({
      id: schema.otaReleases.id,
      sequence: schema.otaReleases.sequence,
      releasedAt: schema.otaReleases.releasedAt,
      manifest: schema.otaReleases.manifest,
      contents: schema.otaReleases.contents,
      locales: schema.otaReleases.locales,
    })
    .from(schema.otaReleases)
    .where(
      and(
        eq(schema.otaReleases.distributionId, distributionId),
        eq(schema.otaReleases.status, "success"),
      ),
    )
    .orderBy(desc(schema.otaReleases.sequence))
    .limit(1);
  return row
    ? {
        releaseId: row.id,
        sequence: row.sequence,
        releasedAt: row.releasedAt,
        manifest: row.manifest,
        contents: row.contents,
        locales: row.locales,
      }
    : null;
}

/** Running experiments whose variants point apps at this distribution. */
export async function loadOtaRunningExperiments(
  distributionId: string,
  client: DatabaseClient = db,
): Promise<OtaReviewExperiment[]> {
  const now = new Date();
  const rows = await client
    .select({
      experimentId: schema.experiments.id,
      name: schema.experiments.name,
      variantKey: schema.experimentVariants.key,
    })
    .from(schema.otaExperimentBindings)
    .innerJoin(
      schema.experimentVariants,
      eq(schema.experimentVariants.id, schema.otaExperimentBindings.variantId),
    )
    .innerJoin(
      schema.experiments,
      eq(schema.experiments.id, schema.experimentVariants.experimentId),
    )
    .where(
      and(
        eq(schema.otaExperimentBindings.distributionId, distributionId),
        eq(schema.experiments.status, "active"),
        isNull(schema.experiments.archivedAt),
        gt(schema.experiments.endAt, now),
      ),
    )
    .orderBy(schema.experiments.name, schema.experimentVariants.key);
  return rows;
}

export type OtaPreparedRelease = {
  snapshot: OtaReleaseSnapshot;
  review: OtaReleaseReview;
};

/** Builds what the next release of `distribution` would deliver and compares it with the live one. */
export async function prepareOtaRelease(
  distribution: Pick<
    OtaDistribution,
    | "id"
    | "organizationId"
    | "projectId"
    | "fileIds"
    | "locales"
    | "format"
    | "branchName"
    | "destinationId"
    | "disabledLocales"
    | "languageMapping"
  >,
  client: DatabaseClient = db,
  options: {
    /**
     * The destination row the release will be written with, when the caller already loaded it.
     * Left out, it is read here.
     */
    destination?: OtaDestinationSettings | null;
  } = {},
): Promise<Result<OtaPreparedRelease, OtaSnapshotError | { code: "project_not_found" }>> {
  const [project] = await client
    .select({
      sourceLocale: schema.projects.sourceLocale,
      approvedTranslationsOnSourceChange: schema.projects.approvedTranslationsOnSourceChange,
    })
    .from(schema.projects)
    .where(eq(schema.projects.id, distribution.projectId))
    .limit(1);
  if (!project) {
    return err({ code: "project_not_found" });
  }

  const snapshot = await buildOtaReleaseSnapshot({
    organizationId: distribution.organizationId,
    projectId: distribution.projectId,
    fileIds: distribution.fileIds,
    locales: distribution.locales,
    format: distribution.format,
    sourceLocale: project.sourceLocale,
    approvedTranslationsOnSourceChange: project.approvedTranslationsOnSourceChange,
    branchName: distribution.branchName,
    aliases: distribution.languageMapping,
    db: client,
  });
  if (!snapshot.ok) {
    return snapshot;
  }

  const [baseline, experiments] = await Promise.all([
    loadOtaReviewBaseline(distribution.id, client),
    loadOtaRunningExperiments(distribution.id, client),
  ]);
  const review = diffOtaRelease({
    proposed: snapshot.value,
    baseline,
    sourceLocale: project.sourceLocale,
    hasSelection: distribution.fileIds.length > 0 && distribution.locales.length > 0,
    disabledLocales: distribution.disabledLocales,
    aliases: distribution.languageMapping,
    experiments,
  });
  const destination =
    options.destination !== undefined
      ? options.destination
      : distribution.destinationId
        ? await getCdnDestination({
            organizationId: distribution.organizationId,
            destinationId: distribution.destinationId,
          })
        : null;
  return ok({
    snapshot: snapshot.value,
    review: {
      ...review,
      previewId: otaReleasePreviewId(
        review.previewId,
        otaDestinationFingerprint(distribution.destinationId, destination),
      ),
    },
  });
}
