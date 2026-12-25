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
/** Every cached QA history in a project, for saves that touch several strings. */
export function qaHistoryQueryKeyRoot(organizationSlug: string, projectId: string) {
  return ["cat-qa-segment-history", organizationSlug, projectId] as const;
}

/** One string's QA history in one locale. */
export function qaHistoryQueryKey(
  organizationSlug: string,
  projectId: string,
  translationKeyId: string,
  targetLocale: string,
) {
  return [
    ...qaHistoryQueryKeyRoot(organizationSlug, projectId),
    translationKeyId,
    targetLocale,
  ] as const;
}
