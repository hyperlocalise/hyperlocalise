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
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { observer } from "mobx-react-lite";

import { PlanHistoryLimit } from "@/components/billing/plan-button";
import { segmentRevisionsQueryKey } from "@/components/content-editor/activity-log/content-editor-segment-revisions-query-key";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { activityHiddenAfterDays } from "@/lib/activity-log/activity-history-limit";
import { withCatBranch } from "@/lib/go-svc/go-svc-cat-api";
import type { ContentEditorChangesBaseline } from "@/packages/content-editor/comparing-versions/changes-baseline";
import { TranslationChanges } from "@/packages/content-editor/comparing-versions/translation-changes";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

import type { ContentEditorSavedVersions } from "./content-editor-saved-versions-context";

/** The newest versions, in one request: older ones are in the string's history. */
const COMPARED_VERSIONS = 100;

/** Loads the versions of a string and marks what changed since one of them. */
export const ContentEditorTranslationChanges = observer(function ContentEditorTranslationChanges({
  segment,
  versions,
  baseline,
  onBaselineChange,
  onHide,
}: {
  segment: ContentEditorSegment;
  versions: ContentEditorSavedVersions;
  baseline: ContentEditorChangesBaseline;
  onBaselineChange: (baseline: ContentEditorChangesBaseline) => void;
  onHide: () => void;
}) {
  // Read here, not in a callback: the text of a segment changes in place.
  const { targetText, targetLocale, status } = segment;
  const savedText = useOptionalCatWorkspace()?.segments.drafts.get(segment.id)?.savedTargetText;
  const sourcePath = segment.sourcePath ?? versions.sourcePath;
  const { organizationSlug, projectId, branch } = versions;
  const revisions = useQuery({
    // The saved text and status, so that a save, also a colleague's, reads the versions again.
    queryKey: [
      ...segmentRevisionsQueryKey({
        organizationSlug,
        projectId,
        segmentId: segment.id,
        sourcePath,
        targetLocale,
      }),
      "changes",
      branch ?? null,
      savedText ?? null,
      status,
    ],
    queryFn: ({ signal }) =>
      versions.client.cat.segmentRevisions(
        organizationSlug,
        projectId,
        segment.id,
        { sourcePath, targetLocale, limit: COMPARED_VERSIONS },
        { ...withCatBranch(branch), signal },
      ),
    placeholderData: keepPreviousData,
  });
  const hiddenAfter = activityHiddenAfterDays(revisions.data && [revisions.data]);

  return (
    <TranslationChanges
      targetText={targetText}
      targetLocale={targetLocale}
      versions={revisions.data?.revisions}
      failed={revisions.isError}
      olderNotice={
        hiddenAfter === null ? null : (
          <PlanHistoryLimit organizationSlug={organizationSlug} days={hiddenAfter} />
        )
      }
      onRetry={() => void revisions.refetch()}
      baseline={baseline}
      onBaselineChange={onBaselineChange}
      onHide={onHide}
    />
  );
});
