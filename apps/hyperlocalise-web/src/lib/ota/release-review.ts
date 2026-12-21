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
  OtaReleaseContents,
} from "@/lib/database/schema/ota";
import type { OtaDistribution } from "@/lib/database/types";
import { canonicalizeLocale } from "@/lib/i18n/locales";
import { err, ok, type Result } from "@/lib/primitives/result/results";

import { androidResourceName } from "./formats";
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
};

export type OtaReviewBlocker = "no_selection" | "no_changes" | "empty_release";

export type OtaReviewExperiment = {
  experimentId: string;
  name: string;
  variantKey: string;
};

export type OtaReleaseReview = {
  /** Identity of the proposed content. Publishing with it fails once the content moves on. */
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
};

function withLeadingSlash(path: string) {
  return path.startsWith("/") ? path : `/${path}`;
}

function unescapeXml(value: string): string {
  return value
    .replaceAll("&lt;", "<")
    .replaceAll("&gt;", ">")
    .replaceAll("&quot;", '"')
    .replaceAll("&apos;", "'")
    .replaceAll("&amp;", "&");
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
    case "android-xml": {
      for (const match of body.matchAll(/<string name="([^"]*)">([\s\S]*?)<\/string>/g)) {
        entries.set(unescapeXml(match[1] ?? ""), unescapeXml(match[2] ?? ""));
      }
      return entries;
    }
    case "ios-strings": {
      for (const match of body.matchAll(/^"((?:\\.|[^"\\])*)" = "((?:\\.|[^"\\])*)";$/gm)) {
        entries.set(unescapeIosString(match[1] ?? ""), unescapeIosString(match[2] ?? ""));
      }
      return entries;
    }
    default: {
      let parsed: unknown;
      try {
        parsed = JSON.parse(body);
      } catch {
        return entries;
      }
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        for (const [key, value] of Object.entries(parsed)) {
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
 * file body. The manifest timestamp is left out, so the same content always has the same id.
 */
export function otaContentIdentity(
  manifest: Pick<OtaManifestSnapshot, "format" | "files" | "languages" | "language_mapping">,
  contents: OtaReleaseContents,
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
    manifest.languages,
    languageMapping,
    sortedContents,
  ]);
  return createHash("sha256").update(canonical).digest("hex");
}

export function otaSnapshotIdentity(snapshot: OtaReleaseSnapshot): string {
  return otaContentIdentity(snapshot.manifest, otaSnapshotContents(snapshot));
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

  const baselineLiveEntries = new Map<string, number>();
  const seen = new Set<string>();
  for (const file of proposed.entries) {
    const slot = `${file.locale}\0${file.exportPath}`;
    seen.add(slot);
    const stat = fileStat(file.exportPath);
    stat.sourcePath = file.sourcePath;
    stat.fileId = file.fileId;
    localeStat(file.locale).publishedEntries += file.entries.length;

    const liveBody = baseline?.contents[file.locale]?.[file.exportPath.replace(/^\//, "")];
    const live = liveBody === undefined ? new Map() : parseOtaFileEntries(baselineFormat, liveBody);
    baselineLiveEntries.set(file.locale, (baselineLiveEntries.get(file.locale) ?? 0) + live.size);

    const proposedByWireKey = new Map<string, { keyId: string; key: string; text: string }>();
    for (const entry of file.entries) {
      proposedByWireKey.set(otaWireKey(baselineFormat, entry.key), entry);
    }
    const excludedByWireKey = new Map(
      file.excluded.map((entry) => [otaWireKey(baselineFormat, entry.key), entry]),
    );

    for (const [wireKey, entry] of proposedByWireKey) {
      const before = live.get(wireKey);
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
    for (const [wireKey, before] of live) {
      if (proposedByWireKey.has(wireKey)) {
        continue;
      }
      const exclusion = excludedByWireKey.get(wireKey);
      record({
        locale: file.locale,
        exportPath: file.exportPath,
        key: exclusion?.key ?? wireKey,
        keyId: exclusion?.keyId ?? null,
        change: "removed",
        before,
        after: null,
        removalReason: exclusion ? "lost_approval" : "key_removed",
        exclusionReason: exclusion?.reason ?? null,
      });
    }
    for (const [wireKey, exclusion] of excludedByWireKey) {
      if (live.has(wireKey)) {
        continue;
      }
      excludedNeverPublished += 1;
      exclusions.push({
        locale: file.locale,
        exportPath: file.exportPath,
        key: exclusion.key,
        keyId: exclusion.keyId,
        reason: exclusion.reason,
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
  } else if (baseline && otaContentIdentity(baseline.manifest, baseline.contents) === previewId) {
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
    "id" | "organizationId" | "projectId" | "fileIds" | "locales" | "format" | "branchName"
  >,
  client: DatabaseClient = db,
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
    experiments,
  });
  return ok({ snapshot: snapshot.value, review });
}
