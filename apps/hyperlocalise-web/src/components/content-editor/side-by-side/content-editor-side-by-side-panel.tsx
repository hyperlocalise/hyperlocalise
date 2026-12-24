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
import { Skeleton } from "@/components/ui/skeleton";
import { Column } from "@/components/ui/layout/column";
import { ArrowLeftIcon, ArrowRightIcon, FileIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useCallback, useMemo, type ComponentProps } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";

import type { ContentEditorSegmentCheckHandler } from "@/components/content-editor/segment/content-editor-segment-checkbox";
import { resolveContentEditorQueueEmptyCopy } from "@/components/content-editor/queue/content-editor-queue-empty-copy";
import {
  ContentEditorQueueEmptyState,
  isContentEditorQueueFiltered,
} from "@/components/content-editor/queue/content-editor-queue-empty-state";
import { ContentEditorQueueSkeletonList } from "@/components/content-editor/queue/content-editor-queue-skeleton-list";
import {
  isQueueTagSearchEnabled,
  type ContentEditorQueueFilter,
} from "@/components/content-editor/queue/content-editor-queue-filter";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { ContentEditorQueuePagination } from "@/components/content-editor/queue/content-editor-queue-panel";
import {
  contentEditorQueuePanelMessages,
  contentEditorSideBySidePanelMessages,
} from "@/components/content-editor/shared/content-editor.messages";
import { isSourceFileIngestInProgress } from "@/lib/projects/files/source-file-ingest-state";
import type {
  ContentEditorFormatCheck,
  ContentEditorSegment,
  ContentEditorSegmentIntelligence,
  ContentEditorTranslationMemoryMatch,
} from "@/components/content-editor/shared/types";
import { ContentEditorNewStringsNotice } from "@/components/content-editor/queue/content-editor-new-strings-notice";
import { ContentEditorDensityPrompt } from "@/components/content-editor/workspace/content-editor-density-prompt";
import { ContentEditorPanelErrorBoundary } from "@/components/content-editor/workspace/content-editor-panel-error-boundary";
import { ContentEditorRowSizeMenu } from "@/components/content-editor/workspace/content-editor-row-size-menu";
import { useContentEditorWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { getLocaleFlagEmoji } from "@/lib/i18n/locales";
import { Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import {
  SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME,
  SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME,
  SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME,
  SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
  SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME,
  sideBySideGridClassName,
  sideBySideMatchAreaClassName,
} from "./content-editor-side-by-side-grid";
import { ContentEditorSideBySideVirtualList } from "./content-editor-side-by-side-virtual-list";

function LocaleTag({ locale }: { locale?: string }) {
  if (!locale) {
    return null;
  }
  const flag = getLocaleFlagEmoji(locale);
  return (
    <span className="inline-flex items-center gap-1 rounded-sm bg-muted px-1 py-px font-mono text-2xs font-normal tracking-normal normal-case">
      {flag ? (
        <Text tagName="span" size="inherit" aria-hidden="true">
          {flag}
        </Text>
      ) : null}
      {locale}
    </span>
  );
}

function SideBySideColumnHeader({
  sourceLocale,
  targetLocale,
  showSelection = false,
  compact = false,
  showSegmentNumbers = false,
  showTmMatch = false,
}: {
  sourceLocale?: string;
  targetLocale?: string;
  showSelection?: boolean;
  compact?: boolean;
  showSegmentNumbers?: boolean;
  showTmMatch?: boolean;
}) {
  return (
    <div
      className={cn(
        sideBySideGridClassName({
          compact,
          selection: showSelection,
          index: showSegmentNumbers,
          match: showTmMatch,
        }),
        "shrink-0 border-b border-border bg-muted-faint px-(--editor-cell-px) py-(--editor-header-py) text-xs font-medium tracking-wide text-muted-foreground uppercase",
      )}
    >
      {showSelection ? <span className={SIDE_BY_SIDE_CHECK_AREA_CLASS_NAME} /> : null}
      {showSegmentNumbers ? (
        <p className={cn(SIDE_BY_SIDE_INDEX_AREA_CLASS_NAME, "text-end")}>
          <Text tagName="span" size="inherit" aria-hidden="true">
            #
          </Text>
          <VisuallyHidden>
            <FormattedMessage {...contentEditorSideBySidePanelMessages.segmentNumberColumn} />
          </VisuallyHidden>
        </p>
      ) : null}
      {/* Compact's status column is a dot wide: its name stays for screen readers. */}
      <p
        className={cn(
          SIDE_BY_SIDE_STATUS_AREA_CLASS_NAME,
          compact ? "sr-only" : "hidden @3xl:block",
        )}
      >
        <FormattedMessage {...contentEditorSideBySidePanelMessages.statusColumn} />
      </p>
      {showTmMatch ? (
        <p className={cn(sideBySideMatchAreaClassName(compact), "justify-center")}>
          <FormattedMessage {...contentEditorSideBySidePanelMessages.matchColumn} />
        </p>
      ) : null}
      <p className={cn(SIDE_BY_SIDE_SOURCE_AREA_CLASS_NAME, "flex items-center gap-1.5")}>
        <Text tagName="span" size="inherit">
          <FormattedMessage {...contentEditorSideBySidePanelMessages.sourceColumn} />
        </Text>
        <LocaleTag locale={sourceLocale} />
      </p>
      <p className={cn(SIDE_BY_SIDE_TARGET_AREA_CLASS_NAME, "flex items-center gap-1.5")}>
        <Text tagName="span" size="inherit">
          <FormattedMessage {...contentEditorSideBySidePanelMessages.translationColumn} />
        </Text>
        <LocaleTag locale={targetLocale} />
      </p>
    </div>
  );
}

function SideBySideFileToolbar({
  filename,
  totalCount,
  position,
  onPrevious,
  onNext,
}: {
  filename?: string;
  totalCount: number | null;
  position: number;
  onPrevious?: () => void;
  onNext?: () => void;
}) {
  const intl = useIntl();
  return (
    <Box
      display="flex"
      flexSize="fixed"
      alignY="center"
      spacing="1u"
      border="bottom"
      paddingX="2u"
      paddingY="1u"
    >
      <FileIcon className="size-4 shrink-0 text-muted-foreground" />
      <Tooltip whenTruncated>
        <TooltipTrigger render={<Text minWidth="0" lineClamp={1} size="small" weight="medium" />}>
          {filename}
        </TooltipTrigger>
        <TooltipContent>{filename}</TooltipContent>
      </Tooltip>
      {totalCount !== null ? (
        <Badge variant="outline" font="mono" numeric="tabular">
          <FormattedMessage
            {...contentEditorSideBySidePanelMessages.stringCount}
            values={{ count: totalCount }}
          />
        </Badge>
      ) : null}
      <Box pushToEnd display="flex" flexSize="fixed" alignY="center" spacing="0.5u">
        <ContentEditorRowSizeMenu className="me-1" />
        <Button
          type="button"
          variant="outline"
          size="icon-compact"

          disabled={!onPrevious}
          onClick={onPrevious}
          aria-label={intl.formatMessage(contentEditorSideBySidePanelMessages.previousString)}
        >
          <ArrowLeftIcon className="size-3.5 rtl:rotate-180" />
        </Button>
        <Column width="3.5rem" alignY="center">
          <Text font="mono" size="xsmall" numeric="tabular" alignment="center" tone="subtle">
            <FormattedMessage
              {...contentEditorSideBySidePanelMessages.segmentPosition}
              values={{ position, total: totalCount ?? "…" }}
            />
          </Text>
        </Column>
        <Button
          type="button"
          variant="outline"
          size="icon-compact"

          disabled={!onNext}
          onClick={onNext}
          aria-label={intl.formatMessage(contentEditorSideBySidePanelMessages.nextString)}
        >
          <ArrowRightIcon className="size-3.5 rtl:rotate-180" />
        </Button>
      </Box>
    </Box>
  );
}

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
        <SideBySideColumnHeader
          sourceLocale={fileContext.sourceLocale}
          targetLocale={fileContext.targetLocale}
          compact={ui.density === "compact"}
          showSegmentNumbers={ui.showSegmentNumbers}
          showTmMatch={ui.showTmMatchColumn}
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
  focusedSegmentId,
  dirtySegmentIds,
  loadingSegmentIds,
  canEditTranslations,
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
  onResetFilters,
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
  primaryActionLabel,
  segmentShareUrl = null,
  className,
}: {
  segments: ContentEditorSegment[];
  focusedSegmentId: string;
  dirtySegmentIds?: ReadonlySet<string>;
  loadingSegmentIds?: ReadonlySet<string>;
  canEditTranslations: boolean;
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
  /** Turns off the filter, search and tags, from the empty state. */
  onResetFilters?: () => void;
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
  onUploadImage?: (segmentId: string, file: File) => void;
  onToggleLocked?: (segmentId: string) => void | Promise<void>;
  onUseTmMatch?: (segmentId: string, match: ContentEditorTranslationMemoryMatch) => void;
  showTmMatchColumn?: boolean;
  tmMatchPercentBySegmentId?: ReadonlyMap<string, number>;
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
    hasSearch,
    hasActiveFilter,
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
      <SideBySideFileToolbar
        filename={fileContext.filename || fileContext.sourcePath}
        totalCount={totalSegments}
        position={segmentPosition}
        onPrevious={hasPreviousSegment ? onPreviousSegment : undefined}
        onNext={hasNextSegment ? onNextSegment : undefined}
      />
      <ContentEditorDensityPrompt />
      <ContentEditorNewStringsNotice />
      <SideBySideColumnHeader
        sourceLocale={fileContext.sourceLocale}
        targetLocale={fileContext.targetLocale}
        showSelection={showSelection && Boolean(onToggleSegmentChecked)}
        compact={store.ui.density === "compact"}
        showSegmentNumbers={store.ui.showSegmentNumbers}
        showTmMatch={showTmMatch}
      />

      <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
        {isTranslationViewLoading && segments.length === 0 ? (
          <ContentEditorQueueSkeletonList className="px-(--editor-cell-px) py-(--editor-row-py)" />
        ) : segments.length === 0 ? (
          <ContentEditorQueueEmptyState
            className="py-8"
            copy={emptyCopy}
            showSpinner={showExtractingSpinner}
            filters={activeFilters}
            onReset={onResetFilters}
            organizationSlug={organizationSlug}
            projectId={projectId}
          />
        ) : (
          <ContentEditorPanelErrorBoundary
            scope="editor"
            resetKeys={[focusedSegmentId, segments.length]}
          >
            <ContentEditorSideBySideVirtualList
              segments={segments}
              focusedSegmentId={focusedSegmentId}
              dirtySegmentIds={dirtySegmentIds}
              canEdit={canEditTranslations}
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
              showSegmentNumbers={store.ui.showSegmentNumbers}
              showTmMatchColumn={showTmMatch}
              tmMatchPercentBySegmentId={tmMatchPercentBySegmentId}
            />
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
              {...contentEditorQueuePanelMessages.paginationSummary}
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
              className="px-2"
              onClick={onLoadMoreQueue}
              pending={isFetchingPage}
            >
              <FormattedMessage {...contentEditorQueuePanelMessages.loadMore} />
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
