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
/** React Query key for a workspace's job templates, shared by Settings and New job. */
export function jobTemplatesQueryKey(organizationSlug: string, options?: { archived?: boolean }) {
  return [
    "job-templates",
    organizationSlug,
    options?.archived ? "with-archived" : "active",
  ] as const;
}

/** Every job template query of a workspace, for invalidation. */
export function allJobTemplatesQueryKey(organizationSlug: string) {
  return ["job-templates", organizationSlug] as const;
}
