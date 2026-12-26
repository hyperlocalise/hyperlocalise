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
export type NativeLocaleReadinessValue =
  | "ready"
  | "missing"
  | "changed"
  | "stale"
  | "in_progress"
  | "needs_review";

/** Countable strings of one file in one locale. Hidden strings and callout fences are left out. */
export type FileLocaleStringCounts = {
  total: number;
  /** Strings with visible, non-rejected text. */
  translated: number;
  approved: number;
};

/**
 * A file's readiness in one locale, derived from its strings rather than its jobs, so
 * hand-translated strings count, a new upload keeps its translations, and a failed later job does
 * not hide finished work. go-svc's `nativeFileLocaleReadinessSQL` applies the same rules.
 */
export function nativeFileLocaleReadinessFromCounts(
  counts: FileLocaleStringCounts | undefined,
): NativeLocaleReadinessValue {
  if (!counts || counts.total <= 0 || counts.translated <= 0) {
    return "missing";
  }
  if (counts.translated < counts.total) {
    return "in_progress";
  }
  if (counts.approved < counts.total) {
    return "needs_review";
  }
  return "ready";
}

export function buildNativeFileLocaleReadiness(input: {
  targetLocales: readonly string[];
  /** Total countable strings in the file. */
  total: number;
  /** Translated and approved string counts by locale. */
  countsByLocale: ReadonlyMap<string, { translated: number; approved: number }>;
}): Record<string, NativeLocaleReadinessValue> {
  const result: Record<string, NativeLocaleReadinessValue> = {};

  for (const locale of input.targetLocales) {
    const counts = input.countsByLocale.get(locale);
    result[locale] = nativeFileLocaleReadinessFromCounts({
      total: input.total,
      translated: counts?.translated ?? 0,
      approved: counts?.approved ?? 0,
    });
  }

  return result;
}

export function resolveFileLocaleReadiness(file: {
  provider?: { localeReadiness?: Record<string, unknown> } | null;
  localeReadiness?: Record<string, unknown>;
}): Record<string, unknown> {
  if (file.provider?.localeReadiness && Object.keys(file.provider.localeReadiness).length > 0) {
    return file.provider.localeReadiness;
  }

  return file.localeReadiness ?? {};
}

export function fileNeedsAttentionFromReadiness(localeReadiness: Record<string, unknown>) {
  return Object.values(localeReadiness).some(
    (value) => value === "missing" || value === "stale" || value === "changed",
  );
}

export function countReadyLocales(localeReadiness: Record<string, unknown>) {
  return Object.values(localeReadiness).filter((value) => value === "ready" || value === "complete")
    .length;
}

export function summarizeNativeLocaleReadiness(
  localeReadiness: Record<string, unknown>,
  targetLocaleCount: number,
) {
  if (targetLocaleCount === 0) {
    return null;
  }

  const summary = Object.entries(localeReadiness);
  if (summary.length === 0) {
    return `${targetLocaleCount} missing`;
  }

  const ready = summary.filter(([, value]) => value === "ready" || value === "complete").length;
  const missing = summary.filter(([, value]) => value === "missing" || value === "stale").length;
  const changed = summary.filter(([, value]) => value === "changed").length;
  const inProgress = summary.filter(([, value]) => value === "in_progress").length;
  const needsReview = summary.filter(([, value]) => value === "needs_review").length;

  const parts: string[] = [];
  if (ready > 0) parts.push(`${ready} ready`);
  if (missing > 0) parts.push(`${missing} missing`);
  if (changed > 0) parts.push(`${changed} changed`);
  if (inProgress > 0) parts.push(`${inProgress} in progress`);
  if (needsReview > 0) parts.push(`${needsReview} review`);

  return parts.length > 0 ? parts.join(" · ") : `${ready}/${targetLocaleCount} locales`;
}
