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

import { ContentEditorEditorCommentsSection } from "@/components/content-editor/editor/content-editor-editor-comments-section";
import { Box } from "@/components/ui/layout/box";
import { ScrollArea } from "@/components/ui/scroll-area";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectDetailsSegment,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";

/** The comments on the string the Details tools follow, where reviewers and PMs answer them. */
const ContentEditorCommentsView = observer(function ContentEditorCommentsView() {
  const store = useContentEditorWorkspace();
  const segment = selectDetailsSegment(store);
  if (!segment) {
    return null;
  }

  const { review } = readViewInputs(store).dependencies;
  const permissions = selectWorkspacePermissions(store);
  const segmentId = segment.id;

  return (
    <ContentEditorPanelErrorBoundary scope="intelligence" resetKeys={[segmentId]}>
      <ScrollArea className="h-full min-h-0">
        <Box paddingX="2u" paddingY="2u" data-inspector-comments>
          <ContentEditorEditorCommentsSection
            segment={segment}
            isLoading={store.isIntelligenceCommentsLoading}
            isPostingComment={store.isPostingComment}
            isResolvingComment={store.isResolvingComment}
            resolvingCommentId={store.resolvingCommentId}
            commentPostError={store.commentPostError}
            canAddComment={permissions.canAddComment}
            supportsIssueComments={permissions.supportsIssueComments}
            onAddComment={
              review.onAddComment ? (input) => review.onAddComment?.(segmentId, input) : undefined
            }
            onResolveComment={
              review.onResolveComment
                ? (commentId) => review.onResolveComment?.(segmentId, commentId)
                : undefined
            }
            onOpenIssueSheet={
              review.onAddToIssueSheet
                ? () => void review.onAddToIssueSheet?.(segmentId)
                : undefined
            }
            variant="inspector"
          />
        </Box>
      </ScrollArea>
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorCommentsView;
