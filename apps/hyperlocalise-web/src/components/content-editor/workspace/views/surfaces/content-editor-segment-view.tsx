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

import { contentEditorFailuresMessages as failureMessages } from "@/packages/content-editor/showing-failures/failures.messages";
import { useAttemptOnString } from "@/components/content-editor/failures/use-attempt-on-string";
import { useContentEditorMutationsMessages as mutationMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { ContentEditorEditorPanel } from "@/components/content-editor/editor/content-editor-editor-panel";
import { isContentEditorImageGenerating } from "@/packages/content-editor/translating-media/image-generation-state";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import {
  approveKeyPluralForms,
  keyPluralFormsOf,
} from "@/packages/content-editor/translating-plurals/plural-rows";

import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import {
  useContentEditorIntelligenceStore,
  useContentEditorSegmentStore,
  useContentEditorWorkspace,
} from "../../content-editor-workspace-context";
import { ContentEditorEditorPanelSkeleton } from "@/packages/content-editor/arranging-panels/panel-skeletons";
import {
  readViewInputs,
  selectAiRecommendationFailure,
  selectEditorNavigation,
  selectNeedsReviewer,
  selectSegmentFormatChecks,
  selectSegmentIntelligence,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";

/** Edits the selected string on its own, one at a time. */
const ContentEditorSegmentView = observer(function ContentEditorSegmentView() {
  const store = useContentEditorWorkspace();
  const segments = useContentEditorSegmentStore();
  const intelligence = useContentEditorIntelligenceStore();
  const attemptOnString = useAttemptOnString();
  const inputs = readViewInputs(store);
  const segment = inputs.selectedSegment;

  if (store.ui.translationViewLoading || !segment) {
    return <ContentEditorEditorPanelSkeleton />;
  }

  const { shell, dependencies, canLookupContext = false } = inputs;
  const { navigation, editing, review } = dependencies;
  const canUseAiRecommendation = inputs.canUseAiRecommendation ?? false;
  const { canEdit, canApprove, canAddComment } = selectWorkspacePermissions(store);
  const { segmentPosition, totalSegments, hasPreviousSegment, hasNextSegment } =
    selectEditorNavigation(store);
  const formatChecks = selectSegmentFormatChecks(store, segment.id);
  const { aiRecommendationError, aiRecommendationCreditExhausted } = selectAiRecommendationFailure(
    store,
    segment.id,
  );
  // An Android <plurals> (a key per form) is edited form by form here too (HL-1410).
  const pluralForms = keyPluralFormsOf(inputs.queueSegments, segment.id);
  const approve = (segmentId: string) => {
    const targetText = store.getSegmentView(segmentId)?.targetText;
    if (targetText !== undefined) void review.onApprove(segmentId, targetText);
  };
  const isApproving = store.isApproving;
  const isSavingDraft = store.isSavingDraft;
  const explainGuideline = review.onExplainGuideline
    ? (check: ContentEditorFormatCheck) => {
        void attemptOnString(segment.id, failureMessages.explain, () =>
          review.onExplainGuideline?.(segment.id, check),
        );
      }
    : undefined;

  return (
    <ContentEditorPanelErrorBoundary scope="editor" resetKeys={[segment.id]}>
      <ContentEditorEditorPanel
        segment={segment}
        segmentPosition={segmentPosition}
        totalSegments={totalSegments ?? inputs.queueSegments.length}
        formatChecks={formatChecks}
        intelligence={selectSegmentIntelligence(store, segment.id)}
        isEditorBusy={isApproving || isSavingDraft}
        isApproving={isApproving}
        isSavingDraft={isSavingDraft}
        isLookingUpContext={store.isLookingUpContext}
        isAiSuggestionLoading={
          intelligence.aiSuggestions.isWaiting(segment.id) && canUseAiRecommendation
        }
        isFormatChecksLoading={intelligence.isRunningFormatChecks || intelligence.isValidating}
        isCommentsLoading={store.isCommentsLoading}
        isSegmentTargetLoading={store.isSegmentTargetLoading}
        isImageBusy={inputs.isImageBusy ?? false}
        isImageGenerating={isContentEditorImageGenerating({
          isPending: inputs.isImageGenerating ?? false,
          pendingExternalStringId: inputs.generatingImageSegmentId,
          targetLocale: segment.targetLocale,
          externalStringId: segment.id,
        })}
        isPostingComment={segments.isPostingComment}
        isResolvingComment={segments.isResolvingComment}
        resolvingCommentId={segments.resolvingCommentId}
        commentPostError={segments.commentPostError}
        providerKind={shell.fileContext.providerKind ?? null}
        canApprove={canApprove}
        needsReviewer={selectNeedsReviewer(store, segment)}
        canAddComment={canAddComment}
        canEditTranslations={canEdit}
        isTargetDirty={store.segments.dirtySegmentIds?.has(segment.id) ?? false}
        canLookupContext={canLookupContext}
        canUseAiRecommendation={canUseAiRecommendation}
        segmentShareUrl={inputs.buildSegmentShareUrl?.(segment) ?? null}
        onTargetChange={(value) => editing.onTargetChange(segment.id, value)}
        pluralForms={pluralForms}
        onPluralFormFocus={navigation.onSelectSegment}
        onPluralFormChange={(formId, value) => editing.onTargetChange(formId, value)}
        onCopySource={() => editing.onTargetChange(segment.id, segment.sourceText)}
        onClearTarget={() => editing.onTargetChange(segment.id, "")}
        onUseAiSuggestion={() => editing.onUseAiSuggestion(segment.id)}
        explainingGuidelineCheckId={store.ui.explainingGuidelineCheckId}
        onExplainGuideline={explainGuideline}
        onMarkMqmError={
          review.onMarkMqmError ? (values) => review.onMarkMqmError!(segment.id, values) : undefined
        }
        onApprove={() => {
          if (pluralForms) {
            approveKeyPluralForms(pluralForms, { focus: navigation.onSelectSegment, approve });
          } else {
            void review.onApprove(segment.id, segment.targetText);
          }
        }}
        onSaveDraft={
          review.onSaveDraft
            ? () => void review.onSaveDraft?.(segment.id, segment.targetText)
            : undefined
        }
        onAddComment={
          review.onAddComment ? (input) => review.onAddComment?.(segment.id, input) : undefined
        }
        onAddToIssueSheet={
          review.onAddToIssueSheet ? () => void review.onAddToIssueSheet?.(segment.id) : undefined
        }
        onResolveComment={
          review.onResolveComment
            ? (commentId) => review.onResolveComment?.(segment.id, commentId)
            : undefined
        }
        primaryActionLabel={shell.primaryActionLabel}
        onAskQuestion={() => review.onAskQuestion(segment.id)}
        onGenerateAiRecommendation={
          canUseAiRecommendation ? () => void review.onReviewWithAi(segment.id) : undefined
        }
        onTreatAsImage={
          editing.onTreatAsImage
            ? (treatAsImage) =>
                attemptOnString(segment.id, mutationMessages.failedToUpdateImageMode, () =>
                  editing.onTreatAsImage?.(segment.id, treatAsImage),
                )
            : undefined
        }
        onTreatAsVideo={
          editing.onTreatAsVideo
            ? (treatAsVideo) =>
                attemptOnString(segment.id, mutationMessages.failedToUpdateVideoMode, () =>
                  editing.onTreatAsVideo?.(segment.id, treatAsVideo),
                )
            : undefined
        }
        onRegenerateImage={
          editing.onRegenerateImage
            ? () =>
                attemptOnString(segment.id, mutationMessages.failedToRegenerateImage, () =>
                  editing.onRegenerateImage?.(segment.id),
                )
            : undefined
        }
        onUploadImage={
          editing.onUploadImage
            ? (file, onSent) =>
                attemptOnString(segment.id, mutationMessages.failedToUploadImage, () =>
                  editing.onUploadImage?.(segment.id, file, { onSent }),
                )
            : undefined
        }
        onToggleLocked={
          review.onSetLocked
            ? () => review.onSetLocked?.([segment.id], !segment.isLocked)
            : undefined
        }
        aiRecommendationError={aiRecommendationError}
        aiRecommendationCreditExhausted={aiRecommendationCreditExhausted}
        onPrevious={navigation.onPreviousSegment}
        onNext={navigation.onNextSegment}
        onPreviousUntranslated={navigation.onPreviousUntranslatedSegment}
        onNextUntranslated={navigation.onNextUntranslatedSegment}
        hasPreviousSegment={hasPreviousSegment}
        hasNextSegment={hasNextSegment}
        showKeyboardHints={!store.ui.shortcutHintsHidden}
      />
    </ContentEditorPanelErrorBoundary>
  );
});

export default ContentEditorSegmentView;
