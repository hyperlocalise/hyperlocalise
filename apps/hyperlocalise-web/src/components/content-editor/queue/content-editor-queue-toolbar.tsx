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
import { ListChecksIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { useHotkeys } from "@/hooks/use-hotkeys";
import { FormattedMessage, useIntl } from "react-intl";

import { Button, ButtonChevron } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Spinner } from "@/components/ui/spinner";
import { ViewToolbarControls, ViewToolbarIconButton } from "@/components/ui/view-toolbar";
import { ViewToolbarStore } from "@/components/ui/view-toolbar-store";
import { SearchField } from "@/components/ui/search-field";
import type { CatBilingualImportHandler } from "@/packages/content-editor/importing-and-exporting/bilingual-import";
import type { ContentEditorFindReplaceHandlers } from "@/packages/content-editor/replacing-text/find-replace";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { CONTENT_EDITOR_SEARCH_MAX_LENGTH } from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import { isCatQueueFilterEmpty } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import {
  contentEditorQueueFilterValues,
  contentEditorQueueSortValues,
  isQueueTagSearchEnabled,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "@/packages/content-editor/filtering-strings/queue-filter";
import { contentEditorQueueFilterCategoryMessages as messages } from "@/packages/content-editor/filtering-strings/filter-categories.messages";
import type { ContentEditorQueueFilters } from "@/packages/content-editor/filtering-strings/filter-fields";
import { ContentEditorQueueFilterMenu } from "@/packages/content-editor/filtering-strings/filter-menu";
import { ContentEditorOverflowMenu } from "./content-editor-overflow-menu";
import { ContentEditorViewMenu } from "./content-editor-view-menu";
import {
  ContentEditorWorkspaceQueueFilterRegistration,
  useContentEditorWorkspaceTagSearch,
} from "./content-editor-workspace-queue-filters";
import { contentEditorTagSearchMessages } from "@/packages/content-editor/filtering-strings/tag-search.messages";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import { ContentEditorShortcutHint } from "@/packages/content-editor/using-shortcuts/shortcut-hints";
import type { ContentEditorBulkAction } from "@/components/content-editor/workspace/store/content-editor-bulk-action-store";
import {
  contentEditorBulkBarMessages,
  contentEditorBulkProgressMessages,
  contentEditorOverflowMenuMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";
import { filterNameMessages } from "@/packages/content-editor/filtering-strings/filter-names.messages";
import { contentEditorSourceReviewMessages } from "@/packages/strings/describing-strings/source-review.messages";

export const ContentEditorQueueToolbar = observer(function ContentEditorQueueToolbar({
  savedViews,
  extensionControls,
  search = "",
  onSearchChange,
  isSearching = false,
  queueFilter = "all",
  onQueueFilterChange,
  availableQueueFilters = contentEditorQueueFilterValues,
  queueSort = "file_order",
  onQueueSortChange,
  availableQueueSorts = contentEditorQueueSortValues,
  queueFilterQualifier,
  onQueueFilterQualifierChange,
  queueAdvanced,
  onQueueAdvancedChange,
  providerKind,
  organizationSlug,
  projectId,
  selectionMode = false,
  onSelectionModeChange,
  selectedCount = 0,
  visibleCount = 0,
  onSelectAllVisible,
  onClearChecked,
  onBulkApprove,
  onBulkSkip,
  onBulkHide,
  onBulkUnhide,
  onBulkLock,
  onBulkUnlock,
  onBulkApproveSource,
  onBulkCreateTask,
  onBulkEditTags,
  onDismissNewTaskHint,
  isBulkActionPending = false,
  bulkAction = null,
  bulkProgress,
  onStopBulkAction,
  isBulkActionStopping,
  bulkActionLocale,
  isQueueLoading = false,
  onDownloadFilteredView,
  isDownloadingFilteredView = false,
  onImportBilingualFile,
  isImportingBilingualFile = false,
  findReplace,
}: {
  /** The person's saved views, before the search. */
  savedViews?: ReactNode;
  /** Controls other features contribute, placed before the built-in ones. */
  extensionControls?: ReactNode;
  search?: string;
  onSearchChange?: (value: string) => void;
  isSearching?: boolean;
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
  providerKind?: string | null;
  organizationSlug?: string;
  projectId?: string;
  selectionMode?: boolean;
  onSelectionModeChange?: (enabled: boolean) => void;
  selectedCount?: number;
  visibleCount?: number;
  onSelectAllVisible?: () => void;
  onClearChecked?: () => void;
  onBulkApprove?: () => void;
  onBulkSkip?: () => void;
  onBulkHide?: () => void;
  onBulkUnhide?: () => void;
  onBulkLock?: () => void;
  onBulkUnlock?: () => void;
  onBulkApproveSource?: () => void;
  onBulkCreateTask?: () => void;
  onBulkEditTags?: () => void;
  /** Set while the new-task hint shows; called when it is dismissed. */
  onDismissNewTaskHint?: () => void;
  isBulkActionPending?: boolean;
  /** The running action, which names the work beside the spinner. */
  bulkAction?: ContentEditorBulkAction | null;
  /** Left out when the action is one request, which reports no count. */
  bulkProgress?: { completed: number; total: number };
  /** Set while the running bulk action can end part way. */
  onStopBulkAction?: () => void;
  isBulkActionStopping?: boolean;
  /**
   * Language that Approve, Lock and Unlock act on, named on those actions. Set where several
   * languages are on screen (the multilingual table). Hide and unhide act on every language,
   * and skip is not saved, so they keep their usual names.
   */
  bulkActionLocale?: string;
  /**
   * When the queue query is showing placeholder data, or the store has not
   * ingested the current snapshot yet, visible segments may still be from the
   * previous page. Bulk select/mutate must wait until both are ready.
   */
  isQueueLoading?: boolean;
  onDownloadFilteredView?: (format: ContentEditorFilteredExportFormat) => void;
  isDownloadingFilteredView?: boolean;
  onImportBilingualFile?: CatBilingualImportHandler;
  isImportingBilingualFile?: boolean;
  findReplace?: ContentEditorFindReplaceHandlers;
}) {
  const intl = useIntl();
  const workspace = useOptionalCatWorkspace();
  // useState, not useMemo: the React Compiler caches what render reads from a store memoised once.
  const [localToolbar] = useState(() => new ViewToolbarStore());
  const viewToolbar = workspace?.viewToolbar ?? localToolbar;
  const filters = useMemo<ContentEditorQueueFilters>(
    () => ({
      filter: queueFilter,
      qualifier: queueFilterQualifier,
      advanced: queueAdvanced,
    }),
    [queueAdvanced, queueFilter, queueFilterQualifier],
  );
  const applyFilters = useCallback(
    (next: ContentEditorQueueFilters) => {
      onQueueFilterChange?.(next.filter);
      onQueueFilterQualifierChange?.(next.qualifier);
      onQueueAdvancedChange?.(next.advanced);
    },
    [onQueueAdvancedChange, onQueueFilterChange, onQueueFilterQualifierChange],
  );
  const canEnterSelectionMode = Boolean(onSelectionModeChange);
  const isSelecting = canEnterSelectionMode && selectionMode;
  const showBulkBar = isSelecting && selectedCount > 0;
  const tagSearchEnabled = isQueueTagSearchEnabled(providerKind);
  const activeFilters = viewToolbar.activeFilters.map((filter) =>
    intl.formatMessage(messages.activeFilter, {
      field: filter.fieldLabel,
      value: filter.valueLabel,
    }),
  );
  // Placeholder reuse or a not-yet-ingested cache hit can keep chrome mounted
  // while the store still holds the previous page — never treat those ids as
  // bulk targets.
  const bulkTargetsReady = !isQueueLoading;
  // The strings of one task ride in the advanced filter.
  const jobId = queueAdvanced?.jobId;
  const selectableVisibleCount = bulkTargetsReady ? visibleCount : 0;
  const tagSearch = useContentEditorWorkspaceTagSearch({
    enabled: tagSearchEnabled,
    search,
    onSearchChange,
    queueAdvanced,
    onQueueAdvancedChange,
    organizationSlug,
    projectId,
  });

  useHotkeys(
    "escape",
    (event) => {
      // A menu or dialog that closed on this Escape has handled it.
      if (event.defaultPrevented) return;
      onSelectionModeChange?.(false);
    },
    { enabled: isSelecting && !isBulkActionPending },
  );

  const selectAllButton = onSelectAllVisible ? (
    <Button
      type="button"
      variant="ghost"
      size="compact"
      // The same height as the other bulk buttons, so the bar is no taller than the toolbar it replaces.
      onClick={onSelectAllVisible}
      disabled={selectableVisibleCount === 0 || isBulkActionPending}
    >
      <FormattedMessage
        {...contentEditorBulkBarMessages.selectAllVisible}
        values={{ count: selectableVisibleCount }}
      />
    </Button>
  ) : null;

  return (
    <Box
      display="flex"
      minWidth="0"
      flexSize="grow"
      flexWrap="wrap"
      alignY="center"
      alignX="end"
      spacing="1u"
    >
      {onQueueFilterChange ? (
        <ContentEditorWorkspaceQueueFilterRegistration
          toolbar={viewToolbar}
          filters={filters}
          availableQueueFilters={availableQueueFilters}
          providerKind={providerKind}
          organizationSlug={organizationSlug}
          projectId={projectId}
          onChange={applyFilters}
        />
      ) : null}
      {jobId && onQueueAdvancedChange ? (
        <Box
          role="status"
          display="flex"
          width="full"
          alignY="center"
          alignX="spaceBetween"
          spacing="1u"
          borderRadius="standard"
          border="standard"
          background="faint"
          paddingX="1u"
          paddingY="0.5u"
          textSize="xsmall"
        >
          <FormattedMessage {...contentEditorQueuePanelMessages.keyJobScope} />
          <Button
            type="button"
            variant="link"
            size="xs"
            onClick={() => {
              const rest = { ...queueAdvanced };
              delete rest.jobId;
              onQueueAdvancedChange(isCatQueueFilterEmpty(rest) ? undefined : rest);
            }}
          >
            <FormattedMessage {...contentEditorQueuePanelMessages.keyJobShowAll} />
          </Button>
        </Box>
      ) : null}
      {onDismissNewTaskHint && isSelecting && onBulkCreateTask ? (
        <Box
          role="status"
          display="flex"
          width="full"
          alignY="center"
          alignX="spaceBetween"
          spacing="1u"
          borderRadius="standard"
          border="standard"
          background="faint"
          paddingX="1u"
          paddingY="0.5u"
          textSize="xsmall"
        >
          <FormattedMessage {...contentEditorQueuePanelMessages.newTaskHint} />
          <Button type="button" variant="link" size="xs" onClick={onDismissNewTaskHint}>
            <FormattedMessage {...contentEditorQueuePanelMessages.newTaskHintDismiss} />
          </Button>
        </Box>
      ) : null}
      {showBulkBar ? (
        <ContentEditorBulkBar
          selectedCount={selectedCount}
          canMutate={bulkTargetsReady && !isBulkActionPending}
          isBulkActionPending={isBulkActionPending}
          bulkAction={bulkAction}
          bulkProgress={bulkProgress}
          onStopBulkAction={onStopBulkAction}
          isBulkActionStopping={isBulkActionStopping}
          selectAllButton={selectAllButton}
          onClearChecked={onClearChecked}
          onBulkApprove={onBulkApprove}
          onBulkSkip={onBulkSkip}
          onBulkHide={onBulkHide}
          onBulkUnhide={onBulkUnhide}
          onBulkLock={onBulkLock}
          onBulkUnlock={onBulkUnlock}
          onBulkApproveSource={onBulkApproveSource}
          actionLocale={bulkActionLocale}
          onBulkCreateTask={onBulkCreateTask}
          onBulkEditTags={onBulkEditTags}
          onDone={() => onSelectionModeChange?.(false)}
        />
      ) : (
        <>
          {savedViews}
          {onSearchChange ? (
            <div className="relative min-w-0 flex-1 basis-full sm:basis-40">
              {tagSearch.active ? (
                // A finished `tag:` word becomes a Labels filter, in the row of active filters.
                <InputGroup size="sm">
                  <InputGroupAddon align="inline-start">
                    <MagnifyingGlassIcon className="size-4 shrink-0 text-muted-foreground" />
                  </InputGroupAddon>
                  <InputGroupInput
                    value={tagSearch.inputValue}
                    onChange={(event) => tagSearch.onInputChange(event.target.value)}
                    onKeyDown={tagSearch.onInputKeyDown}
                    {...tagSearch.inputProps}
                    maxLength={CONTENT_EDITOR_SEARCH_MAX_LENGTH}
                    inputMode="search"
                    enterKeyHint="search"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    placeholder={intl.formatMessage(
                      contentEditorTagSearchMessages.searchPlaceholder,
                    )}
                    aria-label={intl.formatMessage(contentEditorQueuePanelMessages.searchAria)}
                    font="mono"
                    data-content-editor-string-search="true"
                  />
                  {isSearching ? (
                    <InputGroupAddon align="inline-end">
                      <Spinner size="sm" />
                    </InputGroupAddon>
                  ) : null}
                </InputGroup>
              ) : (
                <SearchField
                  size="sm"
                  font="mono"
                  pending={isSearching}
                  value={search}
                  onValueChange={onSearchChange}
                  maxLength={CONTENT_EDITOR_SEARCH_MAX_LENGTH}
                  placeholder={intl.formatMessage(
                    contentEditorQueuePanelMessages.searchPlaceholder,
                  )}
                  label={intl.formatMessage(contentEditorQueuePanelMessages.searchAria)}
                  data-content-editor-string-search="true"
                />
              )}
              {isSearching && tagSearch.active ? null : (
                <ContentEditorShortcutHint shortcut="searchStrings" placement="fieldEnd" />
              )}
              {tagSearch.suggestions}
            </div>
          ) : null}

          {onQueueFilterChange ? <ContentEditorQueueFilterMenu toolbar={viewToolbar} /> : null}

          {isSelecting ? selectAllButton : null}
        </>
      )}

      {isDownloadingFilteredView || isImportingBilingualFile ? (
        <OperationProgress
          layout="inline"
          label={
            <FormattedMessage
              {...(isImportingBilingualFile
                ? contentEditorOverflowMenuMessages.importing
                : contentEditorOverflowMenuMessages.preparingDownload)}
            />
          }
        />
      ) : null}
      <ViewToolbarControls>
        {extensionControls}
        {canEnterSelectionMode && !showBulkBar ? (
          <ViewToolbarIconButton
            label={intl.formatMessage(contentEditorBulkBarMessages.select)}
            active={isSelecting}
            aria-pressed={isSelecting}
            onClick={() => onSelectionModeChange?.(!isSelecting)}
          >
            <ListChecksIcon weight={isSelecting ? "duotone" : "regular"} aria-hidden />
          </ViewToolbarIconButton>
        ) : null}
        <ContentEditorViewMenu
          queueSort={queueSort}
          onQueueSortChange={onQueueSortChange}
          availableQueueSorts={availableQueueSorts}
        />
        <ContentEditorOverflowMenu
          filterLabel={
            activeFilters.length > 0
              ? intl.formatList(activeFilters, { type: "unit" })
              : intl.formatMessage(filterNameMessages.filterAll)
          }
          onDownloadFilteredView={onDownloadFilteredView}
          isDownloadingFilteredView={isDownloadingFilteredView}
          onImportBilingualFile={onImportBilingualFile}
          isImportingBilingualFile={isImportingBilingualFile}
          findReplace={findReplace}
        />
      </ViewToolbarControls>
    </Box>
  );
});

const BULK_ACTION_LABELS = {
  approve: contentEditorBulkProgressMessages.approve,
  skip: contentEditorBulkProgressMessages.skip,
  hide: contentEditorBulkProgressMessages.hide,
  unhide: contentEditorBulkProgressMessages.unhide,
  lock: contentEditorBulkProgressMessages.lock,
  unlock: contentEditorBulkProgressMessages.unlock,
  approve_source: contentEditorBulkProgressMessages.approveSource,
} as const satisfies Record<ContentEditorBulkAction, unknown>;

function ContentEditorBulkBar({
  selectedCount,
  canMutate,
  isBulkActionPending,
  bulkAction = null,
  bulkProgress,
  onStopBulkAction,
  isBulkActionStopping,
  selectAllButton,
  onClearChecked,
  onBulkApprove,
  onBulkSkip,
  onBulkHide,
  onBulkUnhide,
  onBulkLock,
  onBulkUnlock,
  onBulkApproveSource,
  actionLocale,
  onBulkCreateTask,
  onBulkEditTags,
  onDone,
}: {
  selectedCount: number;
  canMutate: boolean;
  isBulkActionPending: boolean;
  /** The running action, which names the work beside the spinner. */
  bulkAction?: ContentEditorBulkAction | null;
  /** Left out when the action is one request, which reports no count. */
  bulkProgress?: { completed: number; total: number };
  /** Set while the running bulk action can end part way. */
  onStopBulkAction?: () => void;
  isBulkActionStopping?: boolean;
  selectAllButton: ReactNode;
  onClearChecked?: () => void;
  onBulkApprove?: () => void;
  onBulkSkip?: () => void;
  onBulkHide?: () => void;
  onBulkUnhide?: () => void;
  onBulkLock?: () => void;
  onBulkUnlock?: () => void;
  onBulkApproveSource?: () => void;
  actionLocale?: string;
  onBulkCreateTask?: () => void;
  onBulkEditTags?: () => void;
  onDone: () => void;
}) {
  const intl = useIntl();
  const language = actionLocale ? formatLocaleDisplayName(intl, actionLocale) : undefined;
  const messages = contentEditorQueuePanelMessages;
  const moreActions = [
    {
      key: "approve-source",
      handler: onBulkApproveSource,
      message: contentEditorSourceReviewMessages.approve,
    },
    { key: "hide", handler: onBulkHide, message: messages.bulkHide },
    { key: "unhide", handler: onBulkUnhide, message: messages.bulkUnhide },
    {
      key: "lock",
      handler: onBulkLock,
      message: language ? messages.bulkLockInLanguage : messages.bulkLock,
    },
    {
      key: "unlock",
      handler: onBulkUnlock,
      message: language ? messages.bulkUnlockInLanguage : messages.bulkUnlock,
    },
    {
      key: "task",
      handler: onBulkCreateTask,
      message: messages.bulkCreateTask,
    },
    {
      key: "tags",
      handler: onBulkEditTags,
      message: contentEditorQueuePanelMessages.bulkEditTags,
    },
  ].filter((action) => Boolean(action.handler));

  return (
    <div
      role="toolbar"
      aria-label={intl.formatMessage(contentEditorBulkBarMessages.barAria)}
      className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 rounded-lg border border-border bg-muted-faint px-2 py-px"
    >
      <Box
        tagName="span"
        role="status"
        paddingX="0.5u"
        textSize="xsmall"
        textWeight="medium"
        textTone="content"
        textNumeric="tabular"
      >
        <FormattedMessage
          {...contentEditorBulkBarMessages.selectedCount}
          values={{ count: selectedCount }}
        />
      </Box>
      {selectAllButton}
      {onBulkApprove ? (
        <Button type="button" size="compact" onClick={onBulkApprove} disabled={!canMutate}>
          <FormattedMessage
            {...(language ? messages.bulkApproveInLanguage : messages.bulkApprove)}
            values={{ language }}
          />
        </Button>
      ) : null}
      {onBulkSkip ? (
        <Button
          type="button"
          variant="outline"
          size="compact"
          onClick={onBulkSkip}
          disabled={!canMutate}
        >
          <FormattedMessage {...messages.bulkSkip} />
        </Button>
      ) : null}
      {moreActions.length > 0 || onClearChecked ? (
        <DropdownMenu>
          <DropdownMenuTrigger
            render={
              <Button
                type="button"
                variant="ghost"
                size="compact"
                weight="regular"
                disabled={isBulkActionPending}
              />
            }
          >
            <FormattedMessage {...contentEditorBulkBarMessages.more} />
            <ButtonChevron />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" width="2xs">
            {moreActions.length > 0 ? (
              <DropdownMenuGroup>
                {moreActions.map((action) => (
                  <DropdownMenuItem key={action.key} onClick={action.handler} disabled={!canMutate}>
                    <FormattedMessage {...action.message} values={{ language }} />
                  </DropdownMenuItem>
                ))}
              </DropdownMenuGroup>
            ) : null}
            {moreActions.length > 0 && onClearChecked ? <DropdownMenuSeparator /> : null}
            {onClearChecked ? (
              <DropdownMenuGroup>
                <DropdownMenuItem onClick={onClearChecked} disabled={isBulkActionPending}>
                  <FormattedMessage {...contentEditorQueuePanelMessages.bulkClearSelection} />
                </DropdownMenuItem>
              </DropdownMenuGroup>
            ) : null}
          </DropdownMenuContent>
        </DropdownMenu>
      ) : null}
      {isBulkActionPending ? (
        <OperationProgress
          layout="inline"
          label={
            <FormattedMessage
              {...BULK_ACTION_LABELS[bulkAction ?? "approve"]}
              // Approved rows leave the selection, so its size shrinks during the run.
              values={{ count: bulkProgress?.total ?? selectedCount }}
            />
          }
          {...bulkProgress}
          onStop={onStopBulkAction}
          isStopping={isBulkActionStopping}
        />
      ) : null}
      <Button
        type="button"
        variant="ghost"
        size="compact"
        selfAlign="end"
        onClick={onDone}
        disabled={isBulkActionPending}
      >
        <FormattedMessage {...contentEditorBulkBarMessages.done} />
      </Button>
    </div>
  );
}
