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

/** Query key of how many strings of a project wait for their source text to be approved. */
export function projectSourceReviewQueryKey(organizationSlug: string, projectId: string) {
  return ["project-source-review", organizationSlug, projectId] as const;
}
