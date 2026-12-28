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
/** The glossary's review queue: the proposals that wait for a decision. */
export function glossaryReviewPath(organizationSlug: string, glossaryId: string): string {
  return `/org/${encodeURIComponent(organizationSlug)}/glossaries/${encodeURIComponent(glossaryId)}?tab=proposals`;
}
