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
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Text, Title } from "@/components/ui/typography";
import { Spinner } from "@/components/ui/spinner";

import type { RenderTranslatedByOptions } from "@/packages/content-editor/filtering-strings/translated-by-options";
import { resolveContentEditorQueueEmptyCopy } from "./no-strings-reason";
import { ListSize } from "@/packages/content-editor/filtering-strings/list-size";
import {
  ContentEditorQueueEmptyState,
  isContentEditorQueueFiltered,
} from "@/packages/content-editor/filtering-strings/no-strings";
import { ContentEditorQueueSkeletonList } from "./string-list-skeleton";
import type { NearbyStrings } from "./nearby-strings";
import type { ContentEditorDensity } from "./row-density";
import type { ContentEditorTextSize } from "@/packages/content-editor/choosing-row-size/text-size";
import { ContentEditorQueueVirtualList, type StringRowBoundary } from "./string-list";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import { noStringsReasonMessages } from "./no-strings-reason.messages";
import { stringListMessages } from "./string-list.messages";
import { StringSearchMatches } from "@/packages/content-editor/filtering-strings/string-search-matches";
import type { ContentEditorSegmentCheckHandler } from "@/packages/content-editor/changing-strings/string-checkbox";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { SourceFileIngestState } from "@/lib/projects/files/source-file-ingest-state";
import { isSourceFileIngestInProgress } from "@/lib/projects/files/source-file-ingest-state";

export type ContentEditorQueuePagination = {
  offset: number;
  limit: number;
  returnedCount: number;
  totalCount: number;
  hasMore: boolean;
  /** Source words of every string that matches the filters, on a loaded page or not. */
  wordCount?: number;
};

export function ContentEditorQueuePanel({
  segments,
  nearbyStrings,
  selectedSegmentId,
  dirtySegmentIds,
  onSelectSegment,
  search = "",
  queueFilter = "all",
  queueFilterQualifier,
  queueAdvanced,
  tagsShown = false,
  onClearSearch,
  onClearFilters,
  onSearchComments,
  renderTranslatedByOptions,
  newStringsNotice,
  RowBoundary,
  checkedSegmentIds,
  onToggleSegmentChecked,
  showSelection = false,
  isFetchingPage = false,
  isQueueLoading = false,
  pagination = null,
  filteredWordCount,
  hasMoreQueue = false,
  onLoadMoreQueue,
  ingestState,
  ingestError,
  density,
  textSize,
}: {
  segments: ContentEditorSegment[];
  /** The strings of the file around those that the filters keep. */
  nearbyStrings?: NearbyStrings;
  selectedSegmentId: string;
  dirtySegmentIds?: ReadonlySet<string>;
  onSelectSegment: (segmentId: string) => void;
  search?: string;
  queueFilter?: ContentEditorQueueFilter;
  queueFilterQualifier?: string;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  /** Native projects search by tag, so the empty state names their tags. */
  tagsShown?: boolean;
  /** Empties the search, from the empty state. */
  onClearSearch?: () => void;
  /** Turns off the filters and tags and keeps the search, from the empty state. */
  onClearFilters?: () => void;
  /** Looks for the search in comments instead, from the empty state. */
  onSearchComments?: () => void;
  /** Names the member or job of a "Translated by" filter in the empty state. */
  renderTranslatedByOptions?: RenderTranslatedByOptions;
  /** Offers the strings that the list has gained. */
  newStringsNotice?: ReactNode;
  RowBoundary?: StringRowBoundary;
  checkedSegmentIds?: ReadonlySet<string>;
  onToggleSegmentChecked?: ContentEditorSegmentCheckHandler;
  showSelection?: boolean;
  isFetchingPage?: boolean;
  isQueueLoading?: boolean;
  pagination?: ContentEditorQueuePagination | null;
  /** The words of the filtered list. Undefined when nothing narrows it or nobody counts them. */
  filteredWordCount?: number;
  hasMoreQueue?: boolean;
  onLoadMoreQueue?: () => boolean | void;
  ingestState?: SourceFileIngestState | null;
  ingestError?: string | null;
  density?: ContentEditorDensity;
  textSize?: ContentEditorTextSize;
}) {
  const loadedCount = segments.length;
  const activeFilters = { queueFilter, search, queueFilterQualifier, queueAdvanced, tagsShown };
  const hasSearch = search.trim().length > 0;
  const hasActiveFilter = isContentEditorQueueFiltered({ ...activeFilters, search: "" });
  const emptyCopy = resolveContentEditorQueueEmptyCopy({ ingestState, ingestError });
  const ingestInProgress = isSourceFileIngestInProgress(ingestState);
  const showExtractingSpinner =
    segments.length === 0 && !hasSearch && !hasActiveFilter && ingestInProgress;
  const showIngestBanner =
    ingestInProgress && segments.length > 0 && !hasSearch && !hasActiveFilter;

  return (
    <div
      className="flex h-full min-h-0 flex-col bg-background lg:border-e lg:border-border"
      data-testid="content-editor-queue"
    >
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-2 border-b border-border px-(--editor-panel-px) py-(--editor-panel-py)">
        <Title tagName="h2" typographyRole="row-title" tone="content">
          <FormattedMessage {...stringListMessages.queueTitle} />
        </Title>
        <ListSize
          strings={pagination && filteredWordCount !== undefined ? pagination.totalCount : null}
          words={filteredWordCount}
        />
      </div>
      {newStringsNotice}

      {isQueueLoading ? (
        <ContentEditorQueueSkeletonList rowCount={pagination?.limit ?? 8} />
      ) : segments.length === 0 ? (
        <ContentEditorQueueEmptyState
          className="pb-3"
          copy={emptyCopy}
          showSpinner={showExtractingSpinner}
          filters={activeFilters}
          onClearSearch={onClearSearch}
          onClearFilters={onClearFilters}
          onSearchComments={onSearchComments}
          renderTranslatedByOptions={renderTranslatedByOptions}
        />
      ) : (
        <>
          {showIngestBanner ? (
            <div className="flex items-center gap-2 border-b border-border px-(--editor-panel-px) py-(--editor-item-py-tight) text-sm text-muted-foreground">
              <Spinner size="sm" />
              <FormattedMessage {...noStringsReasonMessages.extractingSegments} />
            </div>
          ) : null}
          <StringSearchMatches search={search} options={queueAdvanced}>
            <ContentEditorQueueVirtualList
              segments={segments}
              nearbyStrings={nearbyStrings}
              selectedSegmentId={selectedSegmentId}
              dirtySegmentIds={dirtySegmentIds}
              checkedSegmentIds={checkedSegmentIds}
              showSelection={showSelection}
              onToggleSegmentChecked={onToggleSegmentChecked}
              onSelectSegment={onSelectSegment}
              hasMore={hasMoreQueue}
              isLoadingMore={isFetchingPage}
              onNearEnd={onLoadMoreQueue}
              density={density}
              textSize={textSize}
              RowBoundary={RowBoundary}
            />
          </StringSearchMatches>
        </>
      )}

      {pagination ? (
        <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-(--editor-panel-px) py-(--editor-panel-py)">
          <Text size="xsmall" tone="subtle">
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
              type="button"
              variant="outline"
              size="compact"
              onClick={onLoadMoreQueue}
              pending={isFetchingPage}
            >
              <FormattedMessage {...stringListMessages.loadMore} />
            </Button>
          ) : isFetchingPage ? (
            <Spinner size="sm" />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
