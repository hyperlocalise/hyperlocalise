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
import type { UploadMediaFile } from "@/packages/content-editor/translating-media/upload-media-file";
import { ContentEditorWorkspaceQueueEmptyState } from "@/components/content-editor/queue/content-editor-workspace-queue-filters";
import { Skeleton } from "@/components/ui/skeleton";
import { observer } from "mobx-react-lite";
import { useCallback, useMemo, type ComponentProps } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import type { ContentEditorSegmentCheckHandler } from "@/packages/content-editor/changing-strings/string-checkbox";
import { resolveContentEditorQueueEmptyCopy } from "@/packages/content-editor/browsing-strings/no-strings-reason";
import { isContentEditorQueueFiltered } from "@/packages/content-editor/filtering-strings/no-strings";
import { ContentEditorQueueSkeletonList } from "@/packages/content-editor/browsing-strings/string-list-skeleton";
import {
  isQueueTagSearchEnabled,
  type ContentEditorQueueFilter,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { selectFilteredWordCount } from "@/components/content-editor/workspace/views/content-editor-workspace-view-model";
import { StringSearchMatches } from "@/packages/content-editor/filtering-strings/string-search-matches";
import type { ContentEditorQueuePagination } from "@/packages/content-editor/browsing-strings/string-list-panel";
import { stringListMessages } from "@/packages/content-editor/browsing-strings/string-list.messages";
import { isSourceFileIngestInProgress } from "@/lib/projects/files/source-file-ingest-state";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/packages/strings/describing-strings/string-types";
import type { NearbyStrings } from "@/packages/content-editor/browsing-strings/nearby-strings";
import type { StringScreenshot } from "@/packages/content-editor/previewing-strings/string-screenshot-thumbnail";
import { isNativeContentEditorProviderKind } from "@/components/content-editor/shared/content-editor-native-project";
import { ContentEditorWorkspaceNewStringsNotice } from "@/components/content-editor/queue/content-editor-new-strings-notice";
import { ContentEditorDensityPrompt } from "@/components/content-editor/workspace/content-editor-density-prompt";
import { ContentEditorPanelErrorBoundary } from "@/components/content-editor/workspace/content-editor-panel-error-boundary";
import { ContentEditorRowSizeMenu } from "@/components/content-editor/workspace/content-editor-row-size-menu";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";

import { ContentEditorSideBySideVirtualList } from "@/packages/content-editor/editing-side-by-side/row-list";
import {
  ContentEditorSideBySideColumnHeader,
  ContentEditorSideBySideToolbar,
} from "@/packages/content-editor/editing-side-by-side/side-by-side-header";
import { ContentEditorSectionErrorBoundary } from "@/components/content-editor/workspace/content-editor-section-error-boundary";

import { ContentEditorWorkspaceSideBySideRow } from "./content-editor-workspace-side-by-side-row";

/** One row that fails says so in its place, and the others stay. */
const renderRow = (props: ComponentProps<typeof ContentEditorWorkspaceSideBySideRow>) => (
  <ContentEditorSectionErrorBoundary
    section="sideBySide.row"
    className="mx-4 my-2"
    resetKeys={[props.segment.id, props.segment.targetText]}
  >
    <ContentEditorWorkspaceSideBySideRow {...props} />
  </ContentEditorSectionErrorBoundary>
);

export const ContentEditorSideBySidePanelSkeleton = observer(
  function ContentEditorSideBySidePanelSkeleton() {
    const { fileContext, ui } = useContentEditorWorkspace();
    return (
      <div className="@container flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
        <Box
          display="flex"
          flexSize="fixed"
          alignY="center"
          border="bottom"
          paddingX="2u"
          paddingY="1u"
        >
          <Skeleton shape="tile" height={7} width={32} />
        </Box>
        <ContentEditorSideBySideColumnHeader
          sourceLocale={fileContext.sourceLocale}
          targetLocale={fileContext.targetLocale}
          compact={ui.density === "compact"}
          showSegmentNumbers={ui.showSegmentNumbers}
          showTmMatch={ui.showTmMatchColumn}
          showScreenshots={
            ui.showScreenshotColumn && isNativeContentEditorProviderKind(fileContext.providerKind)
          }
        />
        <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
          <ContentEditorQueueSkeletonList className="px-4 py-3" />
        </Box>
      </div>
    );
  },
);

export const ContentEditorSideBySidePanel = observer(function ContentEditorSideBySidePanel({
  segments,
  nearbyStrings,
  focusedSegmentId,
  dirtySegmentIds,
  loadingSegmentIds,
  canEditTranslations,
  focusedNeedsReviewer,
  isPostingComment,
  isLookingUpContext,
  isApproving = false,
  isSavingDraft = false,
  isAiSuggestionLoading = false,
  isFormatChecksLoading = false,
  isImageBusy = false,
  isImageGenerating = false,
  generatingImageSegmentId,
  canUseAiRecommendation = false,
  focusedIntelligence = null,
  aiRecommendationError,
  aiRecommendationCreditExhausted = false,
  formatChecks = [],
  segmentFormatChecks,
  formatCheckLoadingSegmentIds,
  search = "",
  queueFilter = "all",
  queueFilterQualifier,
  queueAdvanced,
  onClearSearch,
  onClearFilters,
  onSearchComments,
  organizationSlug,
  projectId,
  isFetchingPage = false,
  isTranslationViewLoading = false,
  pagination = null,
  hasMoreQueue = false,
  onLoadMoreQueue,
  checkedSegmentIds,
  onToggleSegmentChecked,
  onRowSelectGesture,
  showSelection = false,
  hasPreviousSegment,
  hasNextSegment,
  onPreviousSegment,
  onNextSegment,
  onFocusSegment,
  onTargetChange,
  onApprove,
  onSaveDraft,
  onAddToIssueSheet,
  onUseAiSuggestion,
  onExplainGuideline,
  explainingGuidelineCheckId = null,
  onGenerateAiRecommendation,
  onTreatAsImage,
  onTreatAsVideo,
  onRegenerateImage,
  onUploadImage,
  onToggleLocked,
  onUseTmMatch,
  showTmMatchColumn,
  tmMatchPercentBySegmentId,
  aiMarkBySegmentId,
  onShowHowTranslated,
  screenshotBySegmentId,
  primaryActionLabel,
  segmentShareUrl = null,
  className,
}: {
  segments: ContentEditorSegment[];
  /** The strings of the file around those that the filters keep. */
  nearbyStrings?: NearbyStrings;
  focusedSegmentId: string;
  dirtySegmentIds?: ReadonlySet<string>;
  loadingSegmentIds?: ReadonlySet<string>;
  canEditTranslations: boolean;
  focusedNeedsReviewer?: boolean;
  isPostingComment: boolean;
  isLookingUpContext: boolean;
  isApproving?: boolean;
  isSavingDraft?: boolean;
  isAiSuggestionLoading?: boolean;
  isFormatChecksLoading?: boolean;
  isImageBusy?: boolean;
  isImageGenerating?: boolean;
  generatingImageSegmentId?: string;
  canUseAiRecommendation?: boolean;
  focusedIntelligence?: ContentEditorSegmentIntelligence | null;
  aiRecommendationError?: string;
  /** The suggestion was refused for used-up AI credit; its QA check already says so. */
  aiRecommendationCreditExhausted?: boolean;
  formatChecks?: ContentEditorFormatCheck[];
  segmentFormatChecks?: Record<string, ContentEditorFormatCheck[]>;
  formatCheckLoadingSegmentIds?: ReadonlySet<string>;
  search?: string;
  queueFilter?: ContentEditorQueueFilter;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  /** Empties the search, from the empty state. */
  onClearSearch?: () => void;
  /** Turns off the filters and tags and keeps the search, from the empty state. */
  onClearFilters?: () => void;
  /** Looks for the search in comments instead, from the empty state. */
  onSearchComments?: () => void;
  /** Name the member or job of a "Translated by" filter in the empty state. */
  organizationSlug?: string;
  projectId?: string;
  isFetchingPage?: boolean;
  isTranslationViewLoading?: boolean;
  pagination?: ContentEditorQueuePagination | null;
  hasMoreQueue?: boolean;
  onLoadMoreQueue?: () => boolean | void;
  checkedSegmentIds?: ReadonlySet<string>;
  onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
  onRowSelectGesture?: ComponentProps<
    typeof ContentEditorSideBySideVirtualList
  >["onRowSelectGesture"];
  showSelection?: boolean;
  hasPreviousSegment?: boolean;
  hasNextSegment?: boolean;
  onPreviousSegment?: () => void;
  onNextSegment?: () => void;
  onFocusSegment: (segmentId: string) => void;
  onTargetChange: (segmentId: string, value: string) => void;
  onApprove?: (segmentId: string) => void;
  onSaveDraft?: (segmentId: string) => void;
  onAddToIssueSheet?: (segmentId: string) => void;
  onUseAiSuggestion?: (segmentId: string) => void;
  onExplainGuideline?: (segmentId: string, check: ContentEditorFormatCheck) => void;
  explainingGuidelineCheckId?: string | null;
  onGenerateAiRecommendation?: (segmentId: string) => void;
  onTreatAsImage?: (segmentId: string, treatAsImage: boolean) => void;
  onTreatAsVideo?: (segmentId: string, treatAsVideo: boolean) => void;
  onRegenerateImage?: (segmentId: string) => void;
  onUploadImage?: (
    segmentId: string,
    ...upload: Parameters<UploadMediaFile>
  ) => ReturnType<UploadMediaFile>;
  onToggleLocked?: (segmentId: string) => void | Promise<void>;
  onUseTmMatch?: (segmentId: string, match: ContentEditorTranslationMemoryMatch) => void;
  showTmMatchColumn?: boolean;
  tmMatchPercentBySegmentId?: ReadonlyMap<string, number>;
  /** The strings AI translated, marked under their match %. */
  aiMarkBySegmentId?: ReadonlyMap<string, AiMarkState>;
  /** Opens the panel that says how a string was translated. */
  onShowHowTranslated?: (segmentId: string) => void;
  /** Shows the screenshot column when set. */
  screenshotBySegmentId?: ReadonlyMap<string, StringScreenshot>;
  primaryActionLabel?: string;
  segmentShareUrl?: string | null;
  className?: string;
}) {
  const store = useContentEditorWorkspace();
  const handleVisibleRangeChange = useCallback(
    (range: { visibleSegmentIds: string[]; loadSegmentIds: string[] }) =>
      store.ui.setSideBySideViewport(range),
    [store],
  );

  const loadedCount = segments.length;
  const fileContext = store.fileContext;
  const activeFilters = {
    queueFilter,
    search,
    queueFilterQualifier,
    queueAdvanced,
    tagsShown: isQueueTagSearchEnabled(fileContext.providerKind),
  };
  const hasSearch = search.trim().length > 0;
  const hasActiveFilter = isContentEditorQueueFiltered({ ...activeFilters, search: "" });
  const emptyCopy = resolveContentEditorQueueEmptyCopy({
    ingestState: fileContext.ingestState,
    ingestError: fileContext.ingestError,
  });
  const showExtractingSpinner =
    segments.length === 0 &&
    !hasSearch &&
    !hasActiveFilter &&
    isSourceFileIngestInProgress(fileContext.ingestState);

  const focusedIndex = useMemo(
    () => segments.findIndex((segment) => segment.id === focusedSegmentId),
    [focusedSegmentId, segments],
  );
  const segmentPosition =
    focusedIndex >= 0
      ? (segments[focusedIndex]?.index ?? focusedIndex + 1)
      : (pagination?.offset ?? 0) + 1;
  const totalSegments = pagination?.totalCount ?? (hasMoreQueue ? null : segments.length);
  const showTmMatch = showTmMatchColumn ?? store.ui.showTmMatchColumn;
  const editor = (
    <div className="@container flex h-full min-h-0 min-w-0 flex-col overflow-hidden">
      <ContentEditorSideBySideToolbar
        rowSizeMenu={<ContentEditorRowSizeMenu />}
        filename={fileContext.filename || fileContext.sourcePath}
        totalCount={totalSegments}
        filteredWordCount={selectFilteredWordCount(store)}
        position={segmentPosition}
        onPrevious={hasPreviousSegment ? onPreviousSegment : undefined}
        onNext={hasNextSegment ? onNextSegment : undefined}
      />
      <ContentEditorDensityPrompt />
      <ContentEditorWorkspaceNewStringsNotice />
      <ContentEditorSideBySideColumnHeader
        sourceLocale={fileContext.sourceLocale}
        targetLocale={fileContext.targetLocale}
        showSelection={showSelection && Boolean(onToggleSegmentChecked)}
        compact={store.ui.density === "compact"}
        showSegmentNumbers={store.ui.showSegmentNumbers}
        showTmMatch={showTmMatch}
        showScreenshots={screenshotBySegmentId !== undefined}
      />

      <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
        {isTranslationViewLoading && segments.length === 0 ? (
          <ContentEditorQueueSkeletonList className="px-(--editor-cell-px) py-(--editor-row-py)" />
        ) : segments.length === 0 ? (
          <ContentEditorWorkspaceQueueEmptyState
            className="py-8"
            copy={emptyCopy}
            showSpinner={showExtractingSpinner}
            filters={activeFilters}
            onClearSearch={onClearSearch}
            onClearFilters={onClearFilters}
            onSearchComments={onSearchComments}
            organizationSlug={organizationSlug}
            projectId={projectId}
          />
        ) : (
          <ContentEditorPanelErrorBoundary
            scope="editor"
            resetKeys={[focusedSegmentId, segments.length]}
          >
            <StringSearchMatches search={search} options={queueAdvanced}>
              <ContentEditorSideBySideVirtualList
                segments={segments}
                nearbyStrings={nearbyStrings}
                focusedSegmentId={focusedSegmentId}
                dirtySegmentIds={dirtySegmentIds}
                canEdit={canEditTranslations}
                focusedNeedsReviewer={focusedNeedsReviewer}
                loadingSegmentIds={loadingSegmentIds}
                isApproving={isApproving}
                isSavingDraft={isSavingDraft}
                isPostingComment={isPostingComment}
                isLookingUpContext={isLookingUpContext}
                isAiSuggestionLoading={isAiSuggestionLoading}
                isFormatChecksLoading={isFormatChecksLoading}
                isImageBusy={isImageBusy}
                isImageGenerating={isImageGenerating}
                generatingImageSegmentId={generatingImageSegmentId}
                canUseAiRecommendation={canUseAiRecommendation}
                focusedIntelligence={focusedIntelligence}
                aiRecommendationError={aiRecommendationError}
                aiRecommendationCreditExhausted={aiRecommendationCreditExhausted}
                formatChecks={formatChecks}
                segmentFormatChecks={segmentFormatChecks}
                formatCheckLoadingSegmentIds={formatCheckLoadingSegmentIds}
                primaryActionLabel={primaryActionLabel}
                segmentShareUrl={segmentShareUrl}
                onFocusSegment={onFocusSegment}
                onVisibleRangeChange={handleVisibleRangeChange}
                onTargetChange={onTargetChange}
                onApprove={onApprove}
                onSaveDraft={onSaveDraft}
                onAddToIssueSheet={onAddToIssueSheet}
                onUseAiSuggestion={onUseAiSuggestion}
                onUseTmMatch={onUseTmMatch}
                onExplainGuideline={onExplainGuideline}
                explainingGuidelineCheckId={explainingGuidelineCheckId}
                onGenerateAiRecommendation={onGenerateAiRecommendation}
                onTreatAsImage={onTreatAsImage}
                onTreatAsVideo={onTreatAsVideo}
                onRegenerateImage={onRegenerateImage}
                onUploadImage={onUploadImage}
                onToggleLocked={onToggleLocked}
                checkedSegmentIds={checkedSegmentIds}
                showSelection={showSelection}
                onToggleSegmentChecked={onToggleSegmentChecked}
                onRowSelectGesture={onRowSelectGesture}
                hasMore={hasMoreQueue}
                isLoadingMore={isFetchingPage}
                onNearEnd={onLoadMoreQueue}
                density={store.ui.density}
                oneLine={store.ui.oneLine}
                textSize={store.ui.textSize}
                showSegmentNumbers={store.ui.showSegmentNumbers}
                showTmMatchColumn={showTmMatch}
                tmMatchPercentBySegmentId={tmMatchPercentBySegmentId}
                aiMarkBySegmentId={aiMarkBySegmentId}
                onShowHowTranslated={onShowHowTranslated}
                showScreenshotColumn={screenshotBySegmentId !== undefined}
                screenshotBySegmentId={screenshotBySegmentId}
                showContextNotes={store.ui.showContextNotes}
                renderRow={renderRow}
              />
            </StringSearchMatches>
          </ContentEditorPanelErrorBoundary>
        )}

        <Box
          display="flex"
          flexSize="fixed"
          alignY="center"
          alignX="spaceBetween"
          border="top"
          paddingX="2u"
          paddingY="1u"
          textSize="xsmall"
          textTone="subtle"
        >
          <Text size="inherit">
            <FormattedMessage
              {...stringListMessages.paginationSummary}
              values={{
                count: loadedCount,
                more: hasMoreQueue ? "+" : "",
              }}
            />
          </Text>
          {hasMoreQueue && onLoadMoreQueue ? (
            <Button
              variant="ghost"
              size="compact"
              onClick={onLoadMoreQueue}
              pending={isFetchingPage}
            >
              <FormattedMessage {...stringListMessages.loadMore} />
            </Button>
          ) : (
            <Text tagName="span" size="inherit" />
          )}
        </Box>
      </Box>
    </div>
  );

  return (
    <div className={cn("flex h-full min-h-0 min-w-0 flex-col bg-background", className)}>
      {editor}
    </div>
  );
});
