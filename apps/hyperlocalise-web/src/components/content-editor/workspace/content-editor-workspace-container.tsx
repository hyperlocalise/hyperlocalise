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
import { ContentEditorWorkspacePageFailure } from "@/components/content-editor/failures/content-editor-workspace-page-failure";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  ContentEditorRowMenuProvider,
  type ContentEditorRowMenuSelectionActions,
} from "@/packages/content-editor/editing-side-by-side/row-context-menu";
import type { ContentEditorMultilingualConfig } from "@/components/content-editor/multilingual/content-editor-multilingual-config";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { useEffect, useLayoutEffect } from "react";
import { FormattedMessage } from "react-intl";

import type { ProjectFileContentEditorQueueFile } from "@/api/routes/project/project.schema";
import type { ContentEditorSegmentFileIdentityLookupRef } from "@/components/content-editor/project-file/use-content-editor-mutations";
import type { CatBilingualImportHandler } from "@/packages/content-editor/importing-and-exporting/bilingual-import";
import type { ContentEditorFindReplaceHandlers } from "@/packages/content-editor/replacing-text/find-replace";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";

import type {
  ContentEditorWorkspaceDependencies,
  ContentEditorWorkspaceViewProps,
  PartialCatWorkspaceDependencies,
} from "@/components/content-editor/shared/dependencies";
import type {
  ContentEditorQueueFilter,
  ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import { ContentEditorQueueToolbarConnected } from "@/components/content-editor/queue/content-editor-queue-toolbar-connected";
import { contentEditorWorkspaceContainerMessages } from "@/components/content-editor/shared/content-editor.messages";
import {
  advancedQueueFilterSupportsCommentText,
  type ContentEditorAdvancedQueueFilter,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type {
  ContentEditorSegment,
  ContentEditorWorkspaceState,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorQueryBridge } from "./bridge/content-editor-query-bridge";
import { ContentEditorChatDockPageContextBridge } from "./content-editor-chat-dock-page-context-bridge";
import { ContentEditorPanelErrorBoundary } from "./content-editor-panel-error-boundary";
import { ContentEditorWorkspaceLazySegmentSync } from "./content-editor-workspace-lazy-segment-sync";
import { ContentEditorWorkspaceView } from "./content-editor-workspace";
import {
  ContentEditorWorkspaceProvider,
  useContentEditorWorkspace,
  useOptionalCatWorkspace,
} from "./content-editor-workspace-context";
import type { ContentEditorWorkspaceOrchestrator } from "./content-editor-workspace-orchestrator";
import type { ContentEditorPageNavigationGuardRef } from "./content-editor-page-navigation-guard";
import {
  LivePreviewContext,
  type LivePreview,
} from "@/components/content-editor/live-preview/live-preview-context";
import { ContentEditorLivePreviewSync } from "@/components/content-editor/live-preview/live-preview-sync";
import {
  ContentEditorRowPreferencesSync,
  ContentEditorTextSizeShortcuts,
} from "./content-editor-row-preferences";
import {
  ContentEditorLastStringSync,
  type ContentEditorLastStringInput,
} from "./content-editor-last-string-sync";
import { ContentEditorFirstStrings } from "./content-editor-first-strings";
import { ContentEditorTipsSync } from "./content-editor-tips-sync";
import {
  useContentEditorWorkspaceRuntime,
  type UseCatWorkspaceRuntimeInput,
} from "./use-content-editor-workspace-runtime";
import type { ContentEditorLayoutPresetId } from "@/packages/content-editor/arranging-panels/starting-layouts";
import { ArrowCounterClockwiseIcon } from "@phosphor-icons/react";

export interface ContentEditorWorkspaceContainerProps {
  multilingual?: ContentEditorMultilingualConfig;
  /** The project's staging pages that show drafts, where it has any. */
  livePreview?: LivePreview | null;
  initialState: ContentEditorWorkspaceState;
  /**
   * Opens every file on this starting layout and leaves this browser's saved layouts alone,
   * for demos and stories that need one arrangement.
   */
  layoutPreset?: ContentEditorLayoutPresetId;
  queueSnapshot?: ContentEditorWorkspaceState | null;
  lazySegment?: {
    organizationSlug: string;
    projectId: string;
    sourcePath: string;
    targetLocale: string;
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
    contentEditorFile: ProjectFileContentEditorQueueFile | null | undefined;
    retainedSegmentIdentityRef?: ContentEditorSegmentFileIdentityLookupRef;
    enabled: boolean;
  };
  dependencies?: PartialCatWorkspaceDependencies;
  navigation?: Partial<ContentEditorWorkspaceDependencies["navigation"]>;
  editing?: Partial<ContentEditorWorkspaceDependencies["editing"]>;
  review?: Partial<ContentEditorWorkspaceDependencies["review"]>;
  services?: ContentEditorWorkspaceDependencies["services"];
  className?: string;
  queueSearch?: string;
  onQueueSearchChange?: (value: string) => void;
  queueFilter?: ContentEditorQueueFilter;
  onQueueFilterChange?: (filter: ContentEditorQueueFilter) => void;
  availableQueueFilters?: ContentEditorQueueFilter[];
  queueSort?: ContentEditorQueueSort;
  onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
  availableQueueSorts?: ContentEditorQueueSort[];
  queueFilterQualifier?: string;
  onQueueFilterQualifierChange?: (qualifier: string | undefined) => void;
  queueAdvanced?: ContentEditorAdvancedQueueFilter;
  onQueueAdvancedChange?: (filter: ContentEditorAdvancedQueueFilter | undefined) => void;
  isQueueSearchPending?: boolean;
  isQueueFetchingPage?: boolean;
  isQueueListLoading?: boolean;
  isQueueDataPending?: boolean;
  isTranslationViewLoading?: boolean;
  /** @deprecated Use isQueueListLoading or isQueueDataPending. */
  isQueueLoading?: boolean;
  isImageBusy?: boolean;
  isImageGenerating?: boolean;
  generatingImageSegmentId?: string;
  isMaxLengthSaving?: boolean;
  queuePagination?: ContentEditorWorkspaceViewProps["queuePagination"];
  hasMoreQueue?: boolean;
  onLoadMoreQueue?: () => boolean | void;
  queueIdentity?: string;
  findNextUntranslated?: UseCatWorkspaceRuntimeInput["findNextUntranslated"];
  initialSegmentKeyOrId?: string | null;
  buildSegmentShareUrl?: (segment: ContentEditorSegment) => string | null;
  canLookupFreshContext?: boolean;
  onPageLimitChange?: (pageLimit: number) => void;
  pageNavigationGuardRef?: ContentEditorPageNavigationGuardRef;
  nativeIssuesEnabled?: boolean;
  referenceFilesJobId?: ContentEditorWorkspaceViewProps["referenceFilesJobId"];
  referenceFileCount?: number;
  onDownloadFilteredView?: (format: ContentEditorFilteredExportFormat) => void;
  isDownloadingFilteredView?: boolean;
  onCopyTranslation?: (unsavedCount: number) => void;
  copyTranslationProgress?: { completed: number; total?: number } | null;
  onImportBilingualFile?: CatBilingualImportHandler;
  isImportingBilingualFile?: boolean;
  findReplace?: ContentEditorFindReplaceHandlers;
  /** Stable identity for the open file/locale. Changing this resets workspace data only. */
  fileScopeKey?: string;
  /** Opens the file on the string that was open last. Left out where nothing is remembered. */
  lastString?: ContentEditorLastStringInput;
}

const ContentEditorWorkspaceContainerObserver = observer(
  function ContentEditorWorkspaceContainerObserver({
    store,
    multilingual,
    queueSnapshot,
    lazySegment,
    initialSegmentKeyOrId,
    dependencies,
    navigation,
    editing,
    review,
    services,
    className,
    queueSearch,
    onQueueSearchChange,
    queueFilter,
    onQueueFilterChange,
    availableQueueFilters,
    queueSort,
    onQueueSortChange,
    availableQueueSorts,
    queueFilterQualifier,
    onQueueFilterQualifierChange,
    queueAdvanced,
    onQueueAdvancedChange,
    isQueueSearchPending,
    isQueueFetchingPage,
    isQueueListLoading,
    isQueueDataPending,
    isTranslationViewLoading,
    isQueueLoading: legacyIsQueueLoading,
    isImageBusy,
    isImageGenerating,
    generatingImageSegmentId,
    isMaxLengthSaving,
    queuePagination,
    hasMoreQueue,
    onLoadMoreQueue,
    queueIdentity,
    findNextUntranslated,
    buildSegmentShareUrl,
    canLookupFreshContext,
    onPageLimitChange,
    nativeIssuesEnabled = false,
    referenceFilesJobId,
    referenceFileCount,
    onDownloadFilteredView,
    isDownloadingFilteredView = false,
    onCopyTranslation,
    copyTranslationProgress,
    onImportBilingualFile,
    isImportingBilingualFile = false,
    findReplace,
    fileScopeKey,
    lastString,
  }: ContentEditorWorkspaceContainerProps & { store: ContentEditorWorkspaceOrchestrator }) {
    const userPreferences = useOptionalUserPreferences();
    const controller = useContentEditorWorkspaceRuntime({
      store,
      dependencies,
      navigation,
      editing,
      review,
      services,
      queueFilter,
      onQueueFilterChange,
      buildSegmentShareUrl,
      canLookupFreshContext,
      hasMoreQueue,
      onLoadMoreQueue,
      queueIdentity,
      findNextUntranslated,
      layoutServer: userPreferences?.editorLayouts ?? null,
    });

    useEffect(() => {
      if (queueSort !== undefined && store.queue.sort !== queueSort) {
        store.queue.setSort(queueSort);
      }
    }, [queueSort, store]);

    useEffect(() => {
      if (queueSearch !== undefined && store.queue.search !== queueSearch) {
        store.queue.setSearch(queueSearch);
      }
    }, [queueSearch, store]);

    const resolvedQueueListLoading = isQueueListLoading ?? legacyIsQueueLoading ?? false;
    const resolvedQueueDataPending =
      isQueueDataPending ?? legacyIsQueueLoading ?? resolvedQueueListLoading;

    useLayoutEffect(() => {
      store.ui.setTranslationViewLoading(Boolean(isTranslationViewLoading));
    }, [isTranslationViewLoading, store]);

    // Cache hits make the query look ready before ContentEditorQueryBridge writes the
    // snapshot. Block bulk targets until both the query and the store agree.
    const isQueueBulkBlocked =
      Boolean(resolvedQueueDataPending) || !store.hasIngestedQueueSnapshot(queueSnapshot ?? null);

    // Until the store is reset for this file, its selected segment is the previous file's.
    const isFileScopeSynced = !fileScopeKey || store.fileScopeKey === fileScopeKey;

    const bulkActions = {
      onBulkApprove:
        store.fileContext.canApproveTranslations !== false
          ? () => {
              if (isQueueBulkBlocked) {
                return;
              }
              void controller.handleBulkApprove();
            }
          : undefined,
      onBulkSkip: () => {
        if (isQueueBulkBlocked) {
          return;
        }
        void controller.handleBulkSkip();
      },
      onBulkHide: review?.onBulkHide
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            void controller.handleBulkHide();
          }
        : undefined,
      onBulkUnhide: review?.onBulkUnhide
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            void controller.handleBulkUnhide();
          }
        : undefined,
      onBulkLock:
        review?.onBulkLock || review?.onSetLocked
          ? () => {
              if (isQueueBulkBlocked) {
                return;
              }
              void controller.handleBulkLock();
            }
          : undefined,
      onBulkUnlock:
        review?.onBulkUnlock || review?.onSetLocked
          ? () => {
              if (isQueueBulkBlocked) {
                return;
              }
              void controller.handleBulkUnlock();
            }
          : undefined,
      onBulkApproveSource: review?.onBulkApproveSource
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            void controller.handleBulkApproveSource();
          }
        : undefined,
      onBulkCreateTask: review?.onCreateKeyTask
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            review.onCreateKeyTask?.([...store.queue.checkedSegmentIds], () =>
              store.clearChecked(),
            );
          }
        : undefined,
      onBulkEditTags: review?.onEditKeyTags
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            review.onEditKeyTags?.([...store.queue.checkedSegmentIds], () => store.clearChecked());
          }
        : undefined,
      onBulkEditLimits: review?.onEditKeyLimits
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            review.onEditKeyLimits?.([...store.queue.checkedSegmentIds], () =>
              store.clearChecked(),
            );
          }
        : undefined,
      onBulkDeleteComments: review?.onDeleteComments
        ? () => {
            if (isQueueBulkBlocked) {
              return;
            }
            review.onDeleteComments?.([...store.queue.checkedSegmentIds], () =>
              store.clearChecked(),
            );
          }
        : undefined,
    };

    const rowMenuSelection: ContentEditorRowMenuSelectionActions = {
      getCheckedSegmentIds: () => store.queue.checkedSegmentIds,
      checkForRowMenu: (segmentId) => store.checkSegmentForRowMenu(segmentId),
      releaseRowMenu: () => store.releaseRowMenu(),
      clearChecked: () => store.clearChecked(),
      approve: bulkActions.onBulkApprove,
      hide: bulkActions.onBulkHide,
      unhide: bulkActions.onBulkUnhide,
      lock: bulkActions.onBulkLock,
      unlock: bulkActions.onBulkUnlock,
      approveSource: bulkActions.onBulkApproveSource,
      editLabels: bulkActions.onBulkEditTags,
      editLimit: bulkActions.onBulkEditLimits,
      deleteComments: bulkActions.onBulkDeleteComments,
      createTask: bulkActions.onBulkCreateTask,
      shareUrlOf: controller.resolvedBuildSegmentShareUrl,
    };

    return (
      <>
        <ContentEditorChatDockPageContextBridge projectId={lazySegment?.projectId} />
        <ContentEditorRowPreferencesSync />
        <ContentEditorTextSizeShortcuts />
        <ContentEditorTipsSync />
        <ContentEditorLivePreviewSync />
        <ContentEditorFirstStrings />
        {onPageLimitChange ? (
          <ContentEditorPageLimitSync store={store} onPageLimitChange={onPageLimitChange} />
        ) : null}
        <ContentEditorFileScopeSync
          store={store}
          fileScopeKey={fileScopeKey}
          // The store still describes the previous file here, so the new snapshot comes first.
          sourcePath={
            lazySegment?.sourcePath ??
            queueSnapshot?.fileContext.sourcePath ??
            store.fileContext.sourcePath
          }
          sourceLocale={store.fileContext.sourceLocale}
          targetLocale={
            lazySegment?.targetLocale ??
            queueSnapshot?.fileContext.targetLocale ??
            store.fileContext.targetLocale
          }
        />
        <ContentEditorQueryBridge
          snapshot={queueSnapshot ?? null}
          initialSegmentKeyOrId={initialSegmentKeyOrId}
        />
        {lastString ? (
          <ContentEditorLastStringSync {...lastString} fileScopeKey={fileScopeKey} />
        ) : null}
        {lazySegment ? (
          <ContentEditorWorkspaceLazySegmentSync
            {...lazySegment}
            fileScopeKey={fileScopeKey}
            enabled={lazySegment.enabled && isFileScopeSynced}
          />
        ) : null}

        <ContentEditorPanelErrorBoundary
          scope="queue"
          className="h-auto"
          resetKeys={[controller.queueFilter, queueSearch]}
        >
          <ContentEditorQueueToolbarConnected
            onQueueSearchChange={onQueueSearchChange}
            onQueueFilterChange={controller.handleQueueFilterChange}
            availableQueueFilters={availableQueueFilters}
            queueSort={queueSort}
            onQueueSortChange={onQueueSortChange}
            availableQueueSorts={availableQueueSorts}
            queueFilterQualifier={queueFilterQualifier}
            onQueueFilterQualifierChange={onQueueFilterQualifierChange}
            queueAdvanced={queueAdvanced}
            onQueueAdvancedChange={onQueueAdvancedChange}
            providerKind={lazySegment?.contentEditorFile?.provider?.kind}
            organizationSlug={lazySegment?.organizationSlug}
            projectId={lazySegment?.projectId}
            isSearching={isQueueSearchPending}
            isQueueLoading={isQueueBulkBlocked}
            visibleCount={isQueueBulkBlocked ? 0 : controller.queueSegments.length}
            onSelectAllVisible={() => {
              // Placeholder or not-yet-ingested pages still expose the previous
              // filter's segment ids.
              if (isQueueBulkBlocked) {
                return;
              }
              store.selectAllVisible(controller.queueSegments.map((segment) => segment.id));
            }}
            {...bulkActions}
            onDownloadFilteredView={onDownloadFilteredView}
            isDownloadingFilteredView={isDownloadingFilteredView}
            onCopyTranslation={onCopyTranslation}
            copyTranslationProgress={copyTranslationProgress}
            onImportBilingualFile={onImportBilingualFile}
            isImportingBilingualFile={isImportingBilingualFile}
            findReplace={findReplace}
          />
        </ContentEditorPanelErrorBoundary>
        <ContentEditorWorkspacePageFailure />

        <ContentEditorPanelErrorBoundary
          scope="workspace"
          className={className}
          resetKeys={[
            store.queue.selectedSegmentId,
            controller.queueFilter,
            queueSearch,
            queuePagination?.offset,
          ]}
        >
          <ContentEditorRowMenuProvider value={rowMenuSelection}>
            <ContentEditorWorkspaceView
              multilingual={multilingual}
              shell={controller.shell}
              queueSegments={controller.queueSegments}
              selectedSegment={controller.selectedSegment}
              dependencies={controller.dependencies}
              canLookupContext={controller.canLookupContext}
              showVisualContext={controller.canLoadVisualContext}
              canUseAiRecommendation={controller.canUseAiRecommendation}
              className={className}
              queueSearch={queueSearch}
              isQueueFetchingPage={isQueueFetchingPage}
              isQueueListLoading={resolvedQueueListLoading}
              isQueueDataPending={isQueueBulkBlocked}
              isImageBusy={isImageBusy}
              isImageGenerating={isImageGenerating}
              generatingImageSegmentId={generatingImageSegmentId}
              isMaxLengthSaving={isMaxLengthSaving}
              queuePagination={queuePagination}
              hasMoreQueue={hasMoreQueue}
              onLoadMoreQueue={onLoadMoreQueue}
              queueFilter={controller.queueFilter}
              queueFilterQualifier={queueFilterQualifier}
              queueAdvanced={queueAdvanced}
              onResetQueueFilters={() => {
                controller.handleQueueFilterChange("all");
                onQueueFilterQualifierChange?.(undefined);
                // A key job's scope is where the strings come from, not a filter: it stays.
                onQueueAdvancedChange?.(
                  queueAdvanced?.jobId ? { jobId: queueAdvanced.jobId } : undefined,
                );
                if (onQueueSearchChange) {
                  onQueueSearchChange("");
                } else {
                  store.queue.setSearch("");
                }
              }}
              onSearchQueueComments={
                onQueueSearchChange &&
                onQueueAdvancedChange &&
                queueSearch?.trim() &&
                // Comments are searched for words, not for a pattern.
                !queueAdvanced?.regex &&
                advancedQueueFilterSupportsCommentText(store.fileContext.providerKind)
                  ? () => {
                      onQueueAdvancedChange({
                        ...queueAdvanced,
                        comments: undefined,
                        commentText: queueSearch.trim(),
                      });
                      onQueueSearchChange("");
                    }
                  : undefined
              }
              buildSegmentShareUrl={controller.resolvedBuildSegmentShareUrl}
              organizationSlug={lazySegment?.organizationSlug}
              projectId={lazySegment?.projectId}
              nativeIssuesEnabled={nativeIssuesEnabled}
              referenceFilesJobId={referenceFilesJobId}
              referenceFileCount={referenceFileCount}
              onReloadConcordance={(segmentId) => {
                void controller.handleReloadConcordance(segmentId);
              }}
              onLoadVisualContextPreview={controller.handleLoadVisualContextPreview}
              onLoadVisualContextVideo={controller.handleLoadVisualContextVideo}
            />
          </ContentEditorRowMenuProvider>
        </ContentEditorPanelErrorBoundary>

        <ConfirmDialog
          open={store.unsavedNavigationPrompt !== null}
          onOpenChange={(open) => {
            if (!open) {
              store.dismissUnsavedNavigationPrompt();
            }
          }}
          title={
            <FormattedMessage
              {...contentEditorWorkspaceContainerMessages.unsavedPageNavigationTitle}
            />
          }
          description={
            <FormattedMessage
              {...contentEditorWorkspaceContainerMessages.unsavedPageNavigationDescription}
            />
          }
          cancelLabel={
            <FormattedMessage {...contentEditorWorkspaceContainerMessages.unsavedNavigationStay} />
          }
          confirmLabel={
            <FormattedMessage
              {...contentEditorWorkspaceContainerMessages.unsavedNavigationDiscard}
            />
          }
          icon={ArrowCounterClockwiseIcon}
          onConfirm={() => store.confirmUnsavedNavigation()}
        />
      </>
    );
  },
);

/** Reports the queue page size the layout on screen wants, so the page fetches that many. */
function ContentEditorPageLimitSync({
  store,
  onPageLimitChange,
}: {
  store: ContentEditorWorkspaceOrchestrator;
  onPageLimitChange: (pageLimit: number) => void;
}) {
  useEffect(
    () =>
      reaction(() => store.pageLimit, onPageLimitChange, {
        fireImmediately: true,
      }),
    [onPageLimitChange, store],
  );
  return null;
}

function ContentEditorFileScopeSync({
  store,
  fileScopeKey,
  sourcePath,
  sourceLocale,
  targetLocale,
}: {
  store: ContentEditorWorkspaceOrchestrator;
  fileScopeKey?: string;
  sourcePath: string;
  sourceLocale: string;
  targetLocale: string;
}) {
  useLayoutEffect(() => {
    if (!fileScopeKey) {
      return;
    }

    store.syncFileScope(fileScopeKey, { sourcePath, sourceLocale, targetLocale });
  }, [fileScopeKey, sourceLocale, sourcePath, store, targetLocale]);

  return null;
}

export function ContentEditorWorkspaceContainer({
  initialState,
  initialSegmentKeyOrId,
  layoutPreset,
  queueFilter,
  queueSearch,
  queueSort,
  livePreview = null,
  ...props
}: ContentEditorWorkspaceContainerProps) {
  const existingStore = useOptionalCatWorkspace();
  const inner = (
    <LivePreviewContext.Provider value={livePreview}>
      <ContentEditorWorkspaceContainerInner
        initialState={initialState}
        initialSegmentKeyOrId={initialSegmentKeyOrId}
        queueFilter={queueFilter}
        queueSearch={queueSearch}
        queueSort={queueSort}
        {...props}
      />
    </LivePreviewContext.Provider>
  );

  if (existingStore) {
    return inner;
  }

  return (
    <ContentEditorWorkspaceProvider
      initialState={initialState}
      initialSegmentKeyOrId={initialSegmentKeyOrId}
      layoutPreset={layoutPreset}
      initialQueueFilter={queueFilter}
      initialQueueSort={queueSort}
      initialSearch={queueSearch}
      usesServerQueueFilter={Boolean(props.onQueueFilterChange)}
    >
      {inner}
    </ContentEditorWorkspaceProvider>
  );
}

const ContentEditorWorkspaceContainerInner = observer(
  function ContentEditorWorkspaceContainerInner({
    pageNavigationGuardRef,
    ...props
  }: ContentEditorWorkspaceContainerProps) {
    const store = useContentEditorWorkspace();

    useEffect(() => {
      if (!pageNavigationGuardRef) {
        return;
      }

      pageNavigationGuardRef.current = (proceed) => store.attemptPageNavigation(proceed);

      return () => {
        if (pageNavigationGuardRef.current) {
          pageNavigationGuardRef.current = null;
        }
      };
    }, [pageNavigationGuardRef, store]);

    return <ContentEditorWorkspaceContainerObserver store={store} {...props} />;
  },
);
