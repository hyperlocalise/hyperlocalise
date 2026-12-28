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
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { Box } from "@/components/ui/layout/box";
import {
  ViewToolbarExtensionActiveFilters,
  ViewToolbarExtensionViews,
  ViewToolbarExtensionControls,
} from "@/components/ui/view-toolbar-connected";

import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import type { CatBilingualImportHandler } from "@/packages/content-editor/importing-and-exporting/bilingual-import";
import type { ContentEditorFindReplaceHandlers } from "@/packages/content-editor/replacing-text/find-replace";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";

import {
  contentEditorQueueFilterValues,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import { ContentEditorQueueToolbar } from "./content-editor-queue-toolbar";
import { CAT_QUEUE_TOOLBAR_HOST_ID } from "./content-editor-queue-toolbar-host";
import type { ContentEditorQueueViewState } from "@/packages/content-editor/filtering-strings/saved-view-format";
import { ContentEditorViewMenu } from "./content-editor-view-menu";
import { ContentEditorSavedViews } from "./content-editor-saved-views";
import { useContentEditorGrouping } from "@/components/content-editor/groups/content-editor-grouping-context";
import {
  useContentEditorBulkActionStore,
  useContentEditorQueueStore,
  useContentEditorWorkspace,
} from "@/components/content-editor/workspace/content-editor-workspace-context";
import {
  contentEditorNewTaskParam,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

export const ContentEditorQueueToolbarConnected = observer(
  function ContentEditorQueueToolbarConnected({
    onQueueSearchChange,
    onQueueFilterChange,
    availableQueueFilters = contentEditorQueueFilterValues,
    queueSort = "file_order",
    onQueueSortChange,
    availableQueueSorts,
    queueFilterQualifier,
    onQueueFilterQualifierChange,
    queueAdvanced,
    onQueueAdvancedChange,
    providerKind,
    organizationSlug,
    projectId,
    isSearching = false,
    isQueueLoading = false,
    visibleCount = 0,
    onSelectAllVisible,
    onBulkApprove,
    onBulkSkip,
    onBulkHide,
    onBulkUnhide,
    onBulkLock,
    onBulkUnlock,
    onBulkApproveSource,
    onBulkCreateTask,
    onBulkEditTags,
    onBulkEditLimits,
    onBulkDeleteComments,
    onDownloadFilteredView,
    isDownloadingFilteredView = false,
    onCopyTranslation,
    copyTranslationProgress,
    onImportBilingualFile,
    isImportingBilingualFile = false,
    findReplace,
  }: {
    onQueueSearchChange?: (value: string) => void;
    onQueueFilterChange?: (filter: ContentEditorQueueFilter) => void;
    availableQueueFilters?: ContentEditorQueueFilter[];
    queueSort?: ContentEditorQueueSort;
    onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
    availableQueueSorts?: ContentEditorQueueSort[];
    queueFilterQualifier?: string;
    onQueueFilterQualifierChange?: (qualifier: string | undefined) => void;
    queueAdvanced?: ContentEditorAdvancedQueueFilter;
    onQueueAdvancedChange?: (filter: ContentEditorAdvancedQueueFilter | undefined) => void;
    providerKind?: string | null;
    organizationSlug?: string;
    projectId?: string;
    isSearching?: boolean;
    isQueueLoading?: boolean;
    visibleCount?: number;
    onSelectAllVisible?: () => void;
    onBulkApprove?: () => void;
    onBulkSkip?: () => void;
    onBulkHide?: () => void;
    onBulkUnhide?: () => void;
    onBulkLock?: () => void;
    onBulkUnlock?: () => void;
    onBulkApproveSource?: () => void;
    onBulkCreateTask?: () => void;
    onBulkEditTags?: () => void;
    onBulkEditLimits?: () => void;
    onBulkDeleteComments?: () => void;
    onDownloadFilteredView?: (format: ContentEditorFilteredExportFormat) => void;
    isDownloadingFilteredView?: boolean;
    onCopyTranslation?: (unsavedCount: number) => void;
    copyTranslationProgress?: { completed: number; total?: number } | null;
    onImportBilingualFile?: CatBilingualImportHandler;
    isImportingBilingualFile?: boolean;
    findReplace?: ContentEditorFindReplaceHandlers;
  }) {
    const store = useContentEditorWorkspace();
    const queue = useContentEditorQueueStore();
    const bulk = useContentEditorBulkActionStore();
    const [host, setHost] = useState<HTMLElement | null | undefined>(undefined);
    const grouping = useContentEditorGrouping();

    useEffect(() => {
      setHost(document.getElementById(CAT_QUEUE_TOOLBAR_HOST_ID));
    }, []);

    // Opened from the jobs page to make a task from strings: start with tick boxes on and say
    // what to do next. Dismissing drops the flag from the address so a reload doesn't bring it back.
    const startsNewTask = useSearchParams()?.get(contentEditorNewTaskParam) === "1";
    const [showNewTaskHint, setShowNewTaskHint] = useState(startsNewTask);
    useEffect(() => {
      if (startsNewTask) {
        store.setSelectionMode(true, { persist: false });
      }
    }, [startsNewTask, store]);
    const dismissNewTaskHint = useCallback(() => {
      setShowNewTaskHint(false);
      const url = new URL(window.location.href);
      url.searchParams.delete(contentEditorNewTaskParam);
      window.history.replaceState(null, "", url);
    }, []);

    const fileViewOnly = store.showsFileViewOnly;
    useEffect(() => {
      if (!fileViewOnly) {
        return;
      }

      // When only the file preview is on screen, clear selection mode so stale
      // checkboxes do not carry over to a context without a queue list.
      store.setSelectionMode(false);
    }, [store, fileViewOnly]);

    const handleSearchChange = useCallback(
      (value: string) => {
        store.setQueueSearch(value);
        onQueueSearchChange?.(value);
      },
      [onQueueSearchChange, store],
    );

    const handleFilterChange = useCallback(
      (filter: ContentEditorQueueFilter) => {
        if (onQueueFilterChange) {
          store.queue.setFilter(filter);
          onQueueFilterChange(filter);
          return;
        }

        store.setQueueFilter(filter);
      },
      [onQueueFilterChange, store],
    );

    const handleSortChange = useCallback(
      (sort: ContentEditorQueueSort) => {
        store.queue.setSort(sort);
        onQueueSortChange?.(sort);
      },
      [onQueueSortChange, store],
    );

    const openSavedView = ({
      filter,
      qualifier,
      advanced,
      search,
      sort,
    }: ContentEditorQueueViewState) => {
      handleFilterChange(filter);
      onQueueFilterQualifierChange?.(qualifier);
      // The editor stays on the task it was opened for.
      const jobId = queueAdvanced?.jobId;
      onQueueAdvancedChange?.(jobId ? { ...advanced, jobId } : advanced);
      handleSearchChange(search);
      handleSortChange(sort);
    };

    if (fileViewOnly) {
      // File view lists the queue's strings beside the document, so merging identical strings
      // still applies there. Keep the View menu, which holds that choice, without the queue tools.
      // The docked workspace's View menu also arranges its panels, so it always shows.
      return (grouping || store.layout.hostMounted) && host
        ? createPortal(<ContentEditorViewMenu />, host)
        : null;
    }

    const toolbar = (
      <ContentEditorQueueToolbar
        savedViews={
          <ViewToolbarExtensionViews store={store.viewToolbar} maxVisibleSavedViews={2} />
        }
        extensionControls={<ViewToolbarExtensionControls store={store.viewToolbar} />}
        search={queue.search}
        onSearchChange={onQueueSearchChange ? handleSearchChange : undefined}
        isSearching={isSearching}
        isQueueLoading={isQueueLoading}
        queueFilter={store.queue.filter}
        onQueueFilterChange={handleFilterChange}
        availableQueueFilters={availableQueueFilters}
        queueSort={queueSort}
        onQueueSortChange={onQueueSortChange ? handleSortChange : undefined}
        availableQueueSorts={availableQueueSorts}
        queueFilterQualifier={queueFilterQualifier}
        onQueueFilterQualifierChange={onQueueFilterQualifierChange}
        queueAdvanced={queueAdvanced}
        onQueueAdvancedChange={onQueueAdvancedChange}
        providerKind={providerKind}
        organizationSlug={organizationSlug}
        projectId={projectId}
        selectionMode={queue.selectionMode}
        onSelectionModeChange={(enabled) => store.setSelectionMode(enabled)}
        selectedCount={store.queue.checkedSegmentIds.size}
        visibleCount={visibleCount}
        onSelectAllVisible={onSelectAllVisible}
        onClearChecked={() => store.clearChecked()}
        onBulkApprove={onBulkApprove}
        onBulkSkip={onBulkSkip}
        onBulkHide={onBulkHide}
        onBulkUnhide={onBulkUnhide}
        onBulkLock={onBulkLock}
        onBulkUnlock={onBulkUnlock}
        onBulkApproveSource={onBulkApproveSource}
        onBulkCreateTask={onBulkCreateTask}
        onDismissNewTaskHint={showNewTaskHint ? dismissNewTaskHint : undefined}
        onBulkEditTags={onBulkEditTags}
        onBulkEditLimits={onBulkEditLimits}
        onBulkDeleteComments={onBulkDeleteComments}
        isBulkActionPending={bulk.isPending}
        bulkAction={bulk.isPending ? bulk.action : null}
        bulkActionLocale={store.showsMultilingual ? store.fileContext.targetLocale : undefined}
        bulkProgress={
          bulk.isPending && bulk.totalCount > 0
            ? { completed: bulk.completedCount, total: bulk.totalCount }
            : undefined
        }
        onStopBulkAction={bulk.isPending && bulk.canStop ? () => bulk.stop() : undefined}
        isBulkActionStopping={bulk.isStopping}
        onDownloadFilteredView={onDownloadFilteredView}
        isDownloadingFilteredView={isDownloadingFilteredView}
        onCopyTranslation={onCopyTranslation}
        copyTranslationProgress={copyTranslationProgress}
        onImportBilingualFile={onImportBilingualFile}
        isImportingBilingualFile={isImportingBilingualFile}
        findReplace={findReplace}
      />
    );

    if (host === undefined) {
      return null;
    }

    const activeFilters = (
      <>
        {organizationSlug && projectId && onQueueAdvancedChange && onQueueSearchChange ? (
          <ContentEditorSavedViews
            toolbar={store.viewToolbar}
            organizationSlug={organizationSlug}
            projectId={projectId}
            state={{
              filter: store.queue.filter,
              qualifier: queueFilterQualifier,
              advanced: queueAdvanced,
              search: queue.search,
              sort: queueSort,
            }}
            onOpen={openSavedView}
          />
        ) : null}
        <ViewToolbarExtensionActiveFilters
          store={store.viewToolbar}
          clearKeys={getCatShortcutHotkey("clearFilters")}
        />
      </>
    );

    if (!host) {
      return (
        <>
          <Box
            display="flex"
            flexSize="fixed"
            flexWrap="wrap"
            alignY="center"
            spacing="1u"
            border="bottom"
            paddingX="2u"
            paddingY="1u"
          >
            {toolbar}
          </Box>
          {activeFilters}
        </>
      );
    }

    return (
      <>
        {createPortal(toolbar, host)}
        {activeFilters}
      </>
    );
  },
);
