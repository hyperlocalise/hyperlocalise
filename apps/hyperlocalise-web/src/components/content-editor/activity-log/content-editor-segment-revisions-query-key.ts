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
/** The saved versions of every translation in a project. */
export function segmentRevisionsQueryKeyRoot(organizationSlug: string, projectId: string) {
  return ["content-editor-segment-revisions", organizationSlug, projectId] as const;
}

export function segmentRevisionsQueryKey(input: {
  organizationSlug: string;
  projectId: string;
  segmentId: string;
  sourcePath: string;
  targetLocale: string;
}) {
  return [
    ...segmentRevisionsQueryKeyRoot(input.organizationSlug, input.projectId),
    input.segmentId,
    input.sourcePath,
    input.targetLocale,
  ] as const;
}
