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

import { useAiCreditRefusalToast } from "@/components/billing/use-ai-credit-refusal-toast";
import { ContentEditorSideBySidePanel } from "@/components/content-editor/side-by-side/content-editor-side-by-side-panel";
import type { ContentEditorFormatCheck } from "@/components/content-editor/shared/types";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import { useContentEditorWorkspace } from "../../content-editor-workspace-context";
import {
  isDockedWorkspace,
  readViewInputs,
  selectAiRecommendationFailure,
  selectEditorNavigation,
  selectSegmentFormatChecks,
  selectSegmentIntelligence,
  selectToggleSegmentChecked,
  selectUploadVisualContext,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";

/** Source and translation side by side, one row per string, with the Details pane beside. */
const ContentEditorGridView = observer(function ContentEditorGridView() {
  const store = useContentEditorWorkspace();
  const notifyAiCreditRefusal = useAiCreditRefusalToast();
  const inputs = readViewInputs(store);
  const focusedSegment = inputs.selectedSegment;
  if (!focusedSegment) {
    return null;
  }

  const { shell, dependencies, queueSegments, queueSearch, queueFilter } = inputs;
  const { navigation, editing, review } = dependencies;
  const canUseAiRecommendation = inputs.canUseAiRecommendation ?? false;
  const permissions = selectWorkspacePermissions(store);
  const { hasPreviousSegment, hasNextSegment } = selectEditorNavigation(store);
  const intelligenceSegmentId = store.intelligenceSegmentId;
  const intelligenceSegment = store.intelligenceSegmentView ?? null;
  const formatChecks = selectSegmentFormatChecks(store, focusedSegment.id);
  const { aiRecommendationError, aiRecommendationCreditExhausted } = selectAiRecommendationFailure(
    formatChecks,
    focusedSegment.id,
  );
  const explainGuideline = review.onExplainGuideline
    ? (segmentId: string, check: ContentEditorFormatCheck) => {
        void Promise.resolve(review.onExplainGuideline?.(segmentId, check)).catch((error) => {
          if (!notifyAiCreditRefusal(error)) throw error;
        });
      }
    : undefined;

  return (
    <ContentEditorPanelErrorBoundary
      scope="editor"
      resetKeys={[store.ui.viewMode, queueSearch, queueFilter, focusedSegment.id]}
    >
      <ContentEditorSideBySidePanel
        className="min-h-0 flex-1"
        segments={queueSegments}
        focusedSegmentId={focusedSegment.id}
        intelligenceSegment={intelligenceSegment}
        intelligence={
          intelligenceSegment ? selectSegmentIntelligence(store, intelligenceSegment.id) : null
        }
        dirtySegmentIds={store.dirtySegmentIds}
        loadingSegmentIds={store.loadingSegmentIds}
        canEditTranslations={permissions.canApprove}
        canAddComment={permissions.canAddComment}
        supportsIssueComments={permissions.supportsIssueComments}
        isCommentsLoading={store.isIntelligenceCommentsLoading}
        isPostingComment={store.isPostingComment}
        isResolvingComment={store.isResolvingComment}
        resolvingCommentId={store.resolvingCommentId}
        commentPostError={store.commentPostError}
        isLookingUpContext={store.isLookingUpContext}
        isApproving={store.isApproving}
        isSavingDraft={store.isSavingDraft}
        isAiSuggestionLoading={store.isGeneratingAiRecommendation && canUseAiRecommendation}
        isFormatChecksLoading={store.isRunningFormatChecks || store.isValidating}
        isImageBusy={inputs.isImageBusy ?? false}
        isImageGenerating={inputs.isImageGenerating ?? false}
        generatingImageSegmentId={inputs.generatingImageSegmentId}
        canUseAiRecommendation={canUseAiRecommendation}
        focusedIntelligence={selectSegmentIntelligence(store, focusedSegment.id)}
        aiRecommendationError={aiRecommendationError}
        aiRecommendationCreditExhausted={aiRecommendationCreditExhausted}
        formatChecks={formatChecks}
        segmentFormatChecks={shell.segmentFormatChecks}
        formatCheckLoadingSegmentIds={store.formatCheckLoadingSegmentIds}
        isConcordanceLoading={store.isLoadingConcordance}
        isVisualContextLoading={store.isLoadingVisualContext}
        showAgentContext={store.revealedAgentContextSegmentIds.has(intelligenceSegmentId)}
        showVisualContext={inputs.showVisualContext ?? false}
        canUploadVisualContext={permissions.canUploadVisualContext}
        isUploadingVisualContext={store.viewInputs.uploadingVisualContextSegmentIds.has(
          intelligenceSegmentId,
        )}
        onUploadVisualContext={selectUploadVisualContext(store)}
        canLookupFreshContext={inputs.canLookupContext ?? false}
        search={queueSearch}
        queueFilter={queueFilter}
        isFetchingPage={inputs.isQueueFetchingPage ?? false}
        isTranslationViewLoading={store.ui.translationViewLoading}
        pagination={inputs.queuePagination ?? null}
        hasMoreQueue={inputs.hasMoreQueue ?? false}
        onLoadMoreQueue={inputs.onLoadMoreQueue}
        checkedSegmentIds={store.checkedSegmentIds}
        onToggleSegmentChecked={selectToggleSegmentChecked(store)}
        showSelection={store.selectionMode}
        hasPreviousSegment={hasPreviousSegment}
        hasNextSegment={hasNextSegment}
        onPreviousSegment={navigation.onPreviousSegment}
        onNextSegment={navigation.onNextSegment}
        onFocusSegment={navigation.onSelectSegment}
        onTargetChange={(segmentId, value) => editing.onTargetChange(segmentId, value)}
        onApprove={(segmentId) => {
          const targetText = store.getSegmentView(segmentId)?.targetText;
          if (targetText === undefined) {
            return;
          }
          void review.onApprove(segmentId, targetText);
        }}
        onSaveDraft={
          review.onSaveDraft
            ? (segmentId) => {
                const targetText = store.getSegmentView(segmentId)?.targetText;
                if (targetText === undefined) {
                  return;
                }
                void review.onSaveDraft?.(segmentId, targetText);
              }
            : undefined
        }
        onAddToIssueSheet={
          review.onAddToIssueSheet
            ? (segmentId) => void review.onAddToIssueSheet?.(segmentId)
            : undefined
        }
        onUseAiSuggestion={(segmentId) => editing.onUseAiSuggestion(segmentId)}
        onExplainGuideline={explainGuideline}
        explainingGuidelineCheckId={store.ui.explainingGuidelineCheckId}
        onGenerateAiRecommendation={
          canUseAiRecommendation ? (segmentId) => void review.onReviewWithAi(segmentId) : undefined
        }
        onTreatAsImage={
          editing.onTreatAsImage
            ? (segmentId, treatAsImage) => void editing.onTreatAsImage?.(segmentId, treatAsImage)
            : undefined
        }
        onTreatAsVideo={
          editing.onTreatAsVideo
            ? (segmentId, treatAsVideo) => void editing.onTreatAsVideo?.(segmentId, treatAsVideo)
            : undefined
        }
        onRegenerateImage={
          editing.onRegenerateImage
            ? (segmentId) =>
                void Promise.resolve(editing.onRegenerateImage?.(segmentId)).catch((error) => {
                  if (!notifyAiCreditRefusal(error)) throw error;
                })
            : undefined
        }
        onUploadImage={
          editing.onUploadImage
            ? (segmentId, file) => void editing.onUploadImage?.(segmentId, file)
            : undefined
        }
        onToggleLocked={
          review.onSetLocked
            ? (segmentId) =>
                review.onSetLocked?.([segmentId], !store.getSegmentView(segmentId)?.isLocked)
            : undefined
        }
        onAskQuestion={
          intelligenceSegment ? () => review.onAskQuestion(intelligenceSegment.id) : undefined
        }
        onRefreshContext={() =>
          intelligenceSegment
            ? review.onAskQuestion(intelligenceSegment.id, { forceRefresh: true })
            : undefined
        }
        onUseTmMatch={(segmentId, match) => editing.onUseTmMatch(segmentId, match)}
        onAddComment={
          review.onAddComment
            ? (segmentId, input) => review.onAddComment?.(segmentId, input)
            : undefined
        }
        onResolveComment={
          review.onResolveComment
            ? (segmentId, commentId) => review.onResolveComment?.(segmentId, commentId)
            : undefined
        }
        showMaxLengthEditor={permissions.isNativeProject}
        isMaxLengthSaving={inputs.isMaxLengthSaving ?? false}
        onSetMaxLength={
          editing.onSetMaxLength
            ? (maxLength) => editing.onSetMaxLength!(intelligenceSegmentId, maxLength)
            : undefined
        }
        primaryActionLabel={shell.primaryActionLabel}
        segmentShareUrl={inputs.buildSegmentShareUrl?.(focusedSegment) ?? null}
        showDetailsPane={!isDockedWorkspace(store)}
        organizationSlug={inputs.organizationSlug}
        projectId={inputs.projectId}
        onTmSegmentMutated={
          intelligenceSegment
            ? () => inputs.onReloadConcordance?.(intelligenceSegment.id)
            : undefined
        }
      />
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorGridView;
