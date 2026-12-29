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
/** What the How it was translated panel shows for one version of a string's translation. */
export function howTranslatedQueryKey(input: {
  organizationSlug: string | null | undefined;
  projectId: string | null | undefined;
  sourcePath: string | null | undefined;
  segmentId: string | undefined;
  targetLocale: string | undefined;
  version: number | undefined;
}) {
  return [
    "content-editor-how-translated",
    input.organizationSlug ?? "",
    input.projectId ?? "",
    input.sourcePath ?? "",
    input.segmentId ?? "",
    input.targetLocale ?? "",
    input.version ?? 0,
  ] as const;
}
