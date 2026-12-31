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
import { observer } from "mobx-react-lite";
import { useEffect } from "react";

import { ContentEditorEditorCommentsSection } from "@/packages/content-editor/commenting-on-strings/comments-section";
import { mapSegmentComments } from "@/components/content-editor/project-file/project-file-content-editor-mapper";
import { useContentEditorSegmentComments } from "@/components/content-editor/project-file/use-content-editor-segment-comments";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import {
  useContentEditorSegmentStore,
  useContentEditorWorkspace,
} from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectDetailsSegment,
  selectPanelLocaleFocus,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";
import { ContentEditorPanelLocaleNote } from "./content-editor-panel-locale-note";

/**
 * The comments on the string the Details tools follow, where reviewers and PMs answer them.
 * Following a Multilingual cell in another language, the comments of that language.
 */
const ContentEditorCommentsView = observer(function ContentEditorCommentsView() {
  const store = useContentEditorWorkspace();
  const segments = useContentEditorSegmentStore();
  const segment = selectDetailsSegment(store);
  const focus = segment ? selectPanelLocaleFocus(store, segment.id) : null;
  const multilingual = store.viewInputs.inputs?.multilingual;
  const identity = focus ? multilingual?.identities?.get(focus.segmentId) : undefined;
  const cellComments = useContentEditorSegmentComments({
    organizationSlug: multilingual?.organizationSlug ?? "",
    projectId: multilingual?.projectId ?? "",
    sourcePath: identity?.sourcePath || segment?.sourcePath || multilingual?.sourcePath || "",
    externalResourceId: identity?.externalResourceId ?? multilingual?.externalResourceId,
    resourceType: identity?.resourceType ?? multilingual?.resourceType,
    targetLocale: focus?.locale ?? "",
    externalStringId: focus?.segmentId ?? null,
    enabled: Boolean(focus && multilingual),
  });
  const cellCommentCount = cellComments.data?.length;
  useEffect(() => {
    if (focus && cellCommentCount !== undefined) {
      store.panelLocale.setCommentCount(focus.segmentId, focus.locale, cellCommentCount);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compares `focus` by its fields
  }, [store, focus?.segmentId, focus?.locale, cellCommentCount]);
  if (!segment) {
    return null;
  }

  const { review } = readViewInputs(store).dependencies;
  const permissions = selectWorkspacePermissions(store);
  const segmentId = segment.id;
  const shownSegment: ContentEditorSegment = focus
    ? { ...segment, comments: cellComments.data ? mapSegmentComments(cellComments.data) : [] }
    : segment;
  const targetLocale = focus ? { targetLocale: focus.locale } : {};

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segmentId]}>
      <ScrollArea height="fill">
        <Box paddingX="2u" paddingY="2u" data-inspector-comments>
          <ContentEditorPanelLocaleNote segmentId={segmentId} />
          <ContentEditorEditorCommentsSection
            segment={shownSegment}
            isLoading={
              focus
                ? cellComments.isPending && cellComments.fetchStatus !== "idle"
                : store.isCommentsLoading
            }
            isPostingComment={segments.isPostingComment}
            isResolvingComment={segments.isResolvingComment}
            resolvingCommentId={segments.resolvingCommentId}
            commentPostError={segments.commentPostError}
            canAddComment={permissions.canAddComment}
            supportsIssueComments={permissions.supportsIssueComments}
            onAddComment={
              review.onAddComment
                ? (input) => review.onAddComment?.(segmentId, { ...input, ...targetLocale })
                : undefined
            }
            onResolveComment={
              review.onResolveComment
                ? (commentId) => review.onResolveComment?.(segmentId, commentId, targetLocale)
                : undefined
            }
            onOpenIssueSheet={
              review.onAddToIssueSheet
                ? () => void review.onAddToIssueSheet?.(segmentId)
                : undefined
            }
            targetLocale={focus?.locale}
            variant="inspector"
          />
        </Box>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorCommentsView;
