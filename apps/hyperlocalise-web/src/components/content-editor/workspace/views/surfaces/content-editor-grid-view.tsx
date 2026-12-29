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
import type { AiMarkState } from "@/packages/content-editor/explaining-translations/ai-mark";
import { observer } from "mobx-react-lite";
import { contentEditorFailuresMessages as failureMessages } from "@/packages/content-editor/showing-failures/failures.messages";
import { useAttemptOnString } from "@/components/content-editor/failures/use-attempt-on-string";
import { useContentEditorMutationsMessages as mutationMessages } from "@/components/content-editor/project-file/use-content-editor-mutations.messages";
import { useHotkeys } from "@/hooks/use-hotkeys";

import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import { ContentEditorSideBySidePanel } from "@/components/content-editor/side-by-side/content-editor-side-by-side-panel";
import { useStringScreenshots } from "@/components/content-editor/side-by-side/use-string-screenshots";
import { useAiMarks } from "@/components/content-editor/side-by-side/use-ai-marks";
import { useTmBestMatches } from "@/components/content-editor/side-by-side/use-tm-best-matches";
import type { NearbyStrings } from "@/packages/content-editor/browsing-strings/nearby-strings";
import type { StringScreenshot } from "@/packages/content-editor/previewing-strings/string-screenshot-thumbnail";
import type { ContentEditorFormatCheck } from "@/packages/strings/describing-strings/string-types";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { useNearbyStringsOfList } from "../../use-nearby-strings";
import { ContentEditorPanelErrorBoundary } from "../../content-editor-panel-error-boundary";
import {
  useContentEditorIntelligenceStore,
  useContentEditorQueueStore,
  useContentEditorSegmentStore,
  useContentEditorWorkspace,
} from "../../content-editor-workspace-context";
import {
  readViewInputs,
  selectAiMarkRows,
  selectAiRecommendationFailure,
  selectEditorNavigation,
  selectSegmentFormatChecks,
  selectSegmentIntelligence,
  selectRowSelectGesture,
  selectToggleSegmentChecked,
  selectNeedsReviewer,
  selectWorkspacePermissions,
} from "../content-editor-workspace-view-model";

/** Source and translation side by side, one row per string; the tools dock in their own panels. */
const ContentEditorGridView = observer(function ContentEditorGridView() {
  const store = useContentEditorWorkspace();
  const isNativeProject = isNativeContentEditorProviderKind(store.fileContext.providerKind);
  const { showTmMatchColumn, showScreenshotColumn, showNearbyStrings } = store.ui;
  // Only the Match % and Screenshot columns and nearby strings call go-svc, which needs a signed-in
  // session. Grids without them, such as the homepage demo, must render with no session at all.
  return isNativeProject && (showTmMatchColumn || showScreenshotColumn || showNearbyStrings) ? (
    <ContentEditorGridWithLoadedColumns />
  ) : (
    <ContentEditorGrid />
  );
});

/** The grid with what go-svc knows about each string: its TM match score, screenshot and neighbours. */
const ContentEditorGridWithLoadedColumns = observer(function ContentEditorGridWithLoadedColumns() {
  const store = useContentEditorWorkspace();
  const { client: goSvcClient } = useGoSvcClient();
  const inputs = readViewInputs(store);
  const { showTmMatchColumn, showScreenshotColumn } = store.ui;
  const hasStrings = Boolean(inputs.selectedSegment);
  const tmMatchPercentBySegmentId = useTmBestMatches({
    client: goSvcClient,
    organizationSlug: inputs.organizationSlug,
    projectId: inputs.projectId,
    sourceLocale: store.fileContext.sourceLocale,
    targetLocale: store.fileContext.targetLocale,
    segments: inputs.queueSegments,
    enabled: hasStrings && showTmMatchColumn,
  });
  const aiMarkBySegmentId = useAiMarks({
    client: goSvcClient,
    organizationSlug: inputs.organizationSlug,
    projectId: inputs.projectId,
    targetLocale: store.fileContext.targetLocale,
    rows: showTmMatchColumn ? selectAiMarkRows(store) : [],
    enabled: hasStrings && showTmMatchColumn,
  });
  const screenshotBySegmentId = useStringScreenshots({
    source: inputs.dependencies.services?.stringScreenshots,
    segments: inputs.queueSegments,
    enabled: hasStrings && showScreenshotColumn,
  });
  const nearbyStrings = useNearbyStringsOfList();
  return (
    <ContentEditorGrid
      nearbyStrings={nearbyStrings}
      tmMatchPercentBySegmentId={showTmMatchColumn ? tmMatchPercentBySegmentId : undefined}
      aiMarkBySegmentId={showTmMatchColumn ? aiMarkBySegmentId : undefined}
      screenshotBySegmentId={showScreenshotColumn ? screenshotBySegmentId : undefined}
    />
  );
});

const ContentEditorGrid = observer(function ContentEditorGrid({
  tmMatchPercentBySegmentId,
  aiMarkBySegmentId,
  screenshotBySegmentId,
  nearbyStrings,
}: {
  nearbyStrings?: NearbyStrings;
  tmMatchPercentBySegmentId?: ReadonlyMap<string, number>;
  aiMarkBySegmentId?: ReadonlyMap<string, AiMarkState>;
  screenshotBySegmentId?: ReadonlyMap<string, StringScreenshot>;
}) {
  const store = useContentEditorWorkspace();
  const queue = useContentEditorQueueStore();
  const segments = useContentEditorSegmentStore();
  const intelligence = useContentEditorIntelligenceStore();
  const attemptOnString = useAttemptOnString();
  const inputs = readViewInputs(store);
  const focusedSegment = inputs.selectedSegment;
  const showTmMatchColumn = Boolean(tmMatchPercentBySegmentId);
  if (!focusedSegment) {
    return null;
  }

  const { shell, dependencies, queueSegments, queueSearch, queueFilter } = inputs;
  const { navigation, editing, review } = dependencies;
  const canUseAiRecommendation = inputs.canUseAiRecommendation ?? false;
  const permissions = selectWorkspacePermissions(store);
  const { hasPreviousSegment, hasNextSegment } = selectEditorNavigation(store);
  const formatChecks = selectSegmentFormatChecks(store, focusedSegment.id);
  const { aiRecommendationError, aiRecommendationCreditExhausted } = selectAiRecommendationFailure(
    formatChecks,
    focusedSegment.id,
  );
  const explainGuideline = review.onExplainGuideline
    ? (segmentId: string, check: ContentEditorFormatCheck) => {
        void attemptOnString(segmentId, failureMessages.explain, () =>
          review.onExplainGuideline?.(segmentId, check),
        );
      }
    : undefined;

  return (
    <ContentEditorPanelErrorBoundary
      scope="editor"
      resetKeys={[queueSearch, queueFilter, focusedSegment.id]}
    >
      <ContentEditorSideBySidePanel
        className="min-h-0 flex-1"
        segments={queueSegments}
        nearbyStrings={nearbyStrings}
        focusedSegmentId={focusedSegment.id}
        dirtySegmentIds={store.segments.dirtySegmentIds}
        loadingSegmentIds={store.loadingSegmentIds}
        canEditTranslations={permissions.canEdit}
        focusedNeedsReviewer={selectNeedsReviewer(store, focusedSegment)}
        isPostingComment={segments.isPostingComment}
        isLookingUpContext={store.isLookingUpContext}
        isApproving={store.isApproving}
        isSavingDraft={store.isSavingDraft}
        isAiSuggestionLoading={intelligence.isGeneratingAiRecommendation && canUseAiRecommendation}
        isFormatChecksLoading={intelligence.isRunningFormatChecks || intelligence.isValidating}
        isImageBusy={inputs.isImageBusy ?? false}
        isImageGenerating={inputs.isImageGenerating ?? false}
        generatingImageSegmentId={inputs.generatingImageSegmentId}
        canUseAiRecommendation={canUseAiRecommendation}
        focusedIntelligence={selectSegmentIntelligence(store, focusedSegment.id)}
        aiRecommendationError={aiRecommendationError}
        aiRecommendationCreditExhausted={aiRecommendationCreditExhausted}
        formatChecks={formatChecks}
        segmentFormatChecks={shell.segmentFormatChecks}
        formatCheckLoadingSegmentIds={intelligence.formatCheckLoadingSegmentIds}
        search={queueSearch}
        queueFilter={queueFilter}
        queueFilterQualifier={inputs.queueFilterQualifier}
        queueAdvanced={inputs.queueAdvanced}
        onClearSearch={inputs.onClearQueueSearch}
        onClearFilters={inputs.onClearQueueFilters}
        onSearchComments={inputs.onSearchQueueComments}
        organizationSlug={inputs.organizationSlug}
        projectId={inputs.projectId}
        isFetchingPage={inputs.isQueueFetchingPage ?? false}
        isTranslationViewLoading={store.ui.translationViewLoading}
        pagination={inputs.queuePagination ?? null}
        hasMoreQueue={inputs.hasMoreQueue ?? false}
        onLoadMoreQueue={inputs.onLoadMoreQueue}
        checkedSegmentIds={store.queue.checkedSegmentIds}
        onToggleSegmentChecked={selectToggleSegmentChecked(store)}
        onRowSelectGesture={selectRowSelectGesture(store)}
        showSelection={queue.selectionMode}
        hasPreviousSegment={hasPreviousSegment}
        hasNextSegment={hasNextSegment}
        onPreviousSegment={navigation.onPreviousSegment}
        onNextSegment={navigation.onNextSegment}
        onFocusSegment={navigation.onSelectSegment}
        onTargetChange={(segmentId, value) => editing.onTargetChange(segmentId, value)}
        onApprove={
          permissions.canApprove
            ? (segmentId) => {
                const targetText = store.getSegmentView(segmentId)?.targetText;
                if (targetText === undefined) {
                  return;
                }
                void review.onApprove(segmentId, targetText);
              }
            : undefined
        }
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
            ? (segmentId, treatAsImage) =>
                attemptOnString(segmentId, mutationMessages.failedToUpdateImageMode, () =>
                  editing.onTreatAsImage?.(segmentId, treatAsImage),
                )
            : undefined
        }
        onTreatAsVideo={
          editing.onTreatAsVideo
            ? (segmentId, treatAsVideo) =>
                attemptOnString(segmentId, mutationMessages.failedToUpdateVideoMode, () =>
                  editing.onTreatAsVideo?.(segmentId, treatAsVideo),
                )
            : undefined
        }
        onRegenerateImage={
          editing.onRegenerateImage
            ? (segmentId) =>
                attemptOnString(segmentId, mutationMessages.failedToRegenerateImage, () =>
                  editing.onRegenerateImage?.(segmentId),
                )
            : undefined
        }
        onUploadImage={
          editing.onUploadImage
            ? (segmentId, file, onSent) =>
                attemptOnString(segmentId, mutationMessages.failedToUploadImage, () =>
                  editing.onUploadImage?.(segmentId, file, { onSent }),
                )
            : undefined
        }
        onToggleLocked={
          review.onSetLocked
            ? (segmentId) =>
                review.onSetLocked?.([segmentId], !store.getSegmentView(segmentId)?.isLocked)
            : undefined
        }
        onUseTmMatch={(segmentId, match) => editing.onUseTmMatch(segmentId, match)}
        showTmMatchColumn={showTmMatchColumn}
        tmMatchPercentBySegmentId={tmMatchPercentBySegmentId}
        aiMarkBySegmentId={aiMarkBySegmentId}
        onShowHowTranslated={(segmentId) => {
          navigation.onSelectSegment(segmentId);
          store.showTool("how-translated");
        }}
        screenshotBySegmentId={screenshotBySegmentId}
        primaryActionLabel={shell.primaryActionLabel}
        segmentShareUrl={inputs.buildSegmentShareUrl?.(focusedSegment) ?? null}
      />
      <ContentEditorGridUntranslatedHotkeys
        onPreviousUntranslated={navigation.onPreviousUntranslatedSegment}
        onNextUntranslated={navigation.onNextUntranslatedSegment}
      />
    </ContentEditorPanelErrorBoundary>
  );
});

/**
 * ⌘⇧↑ / ⌘⇧↓ move to the previous or next untranslated string from the grid. The Edit string
 * panel binds them itself, so they stay off while it is on screen and never fire twice. Like
 * the panel's, they do not fire while typing.
 */
const ContentEditorGridUntranslatedHotkeys = observer(
  function ContentEditorGridUntranslatedHotkeys({
    onPreviousUntranslated,
    onNextUntranslated,
  }: {
    onPreviousUntranslated?: () => void;
    onNextUntranslated?: () => void;
  }) {
    const store = useContentEditorWorkspace();
    const segmentPanelShown = store.visibleViews.has("segment");

    useHotkeys(
      getCatShortcutHotkey("previousUntranslated"),
      () => onPreviousUntranslated?.(),
      {
        enabled: !segmentPanelShown && Boolean(onPreviousUntranslated),
        enableOnFormTags: false,
        preventDefault: true,
      },
      [onPreviousUntranslated, segmentPanelShown],
    );

    useHotkeys(
      getCatShortcutHotkey("nextUntranslated"),
      () => onNextUntranslated?.(),
      {
        enabled: !segmentPanelShown && Boolean(onNextUntranslated),
        enableOnFormTags: false,
        preventDefault: true,
      },
      [onNextUntranslated, segmentPanelShown],
    );

    return null;
  },
);

export default ContentEditorGridView;
