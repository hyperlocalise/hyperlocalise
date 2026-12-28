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
import type { QueryClient } from "@tanstack/react-query";

import { syncContentEditorQueuesAfterChange } from "@/components/content-editor/project-file/queue-sync/content-editor-queue-sync";

import { invalidateContentEditorTargets } from "../project-file/live-sync/content-editor-live-registry";
import { segmentRevisionsQueryKeyRoot } from "./content-editor-segment-revisions-query-key";

/**
 * After a restore, which changes one string, or an undo, which can change any string its operation
 * wrote. Open lists update those rows in place instead of reading every loaded page again.
 */
export async function refreshChangedTranslations(
  queryClient: QueryClient,
  { organizationSlug, projectId }: { organizationSlug: string; projectId: string },
  changed: { segmentIds?: string[] } = {},
) {
  const project = [organizationSlug, projectId] as const;
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: segmentRevisionsQueryKeyRoot(...project) }),
    queryClient.invalidateQueries({ queryKey: ["content-editor-activity-logs", ...project] }),
    syncContentEditorQueuesAfterChange(queryClient, { organizationSlug, projectId }, changed),
    invalidateContentEditorTargets(queryClient, { organizationSlug, projectId }),
  ]);
}
