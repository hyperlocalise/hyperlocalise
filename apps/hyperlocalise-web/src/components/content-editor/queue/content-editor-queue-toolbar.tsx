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
import type { ReactNode } from "react";
import { useState } from "react";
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
import { SearchField } from "@/components/ui/search-field";
import type { CatBilingualImportHandler } from "@/lib/projects/content-editor/content-editor-bilingual-import";
import type { ContentEditorFindReplaceHandlers } from "./content-editor-find-replace";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";
import type { ContentEditorAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { CONTENT_EDITOR_SEARCH_MAX_LENGTH } from "@/lib/projects/content-editor/content-editor-workspace-query-params";
import {
  countAdvancedQueueFilterFields,
  includedTagsOnly,
  isCatQueueFilterEmpty,
  withoutShownScope,
} from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";

import {
  contentEditorQueueFilterValues,
  contentEditorQueueSortValues,
  isQueueTagSearchEnabled,
  type ContentEditorQueueFilter,
  type ContentEditorQueueSort,
} from "./content-editor-queue-filter";
import {
  ContentEditorQueueFilterMenu,
  resolveQueueFilterButtonMessage,
} from "./content-editor-queue-filter-menu";
import { ContentEditorAdvancedQueueFilterDialog } from "./content-editor-advanced-queue-filter-dialog";
import { ContentEditorOverflowMenu } from "./content-editor-overflow-menu";
import { ContentEditorViewMenu } from "./content-editor-view-menu";
import { useContentEditorTagSearch } from "./content-editor-tag-search";
import { contentEditorTagSearchMessages } from "./content-editor-tag-search.messages";
import { ContentEditorShortcutHint } from "@/components/content-editor/editor/content-editor-shortcut-hints";
import type { ContentEditorBulkAction } from "@/components/content-editor/workspace/store/content-editor-bulk-action-store";
import {
  contentEditorBulkBarMessages,
  contentEditorBulkProgressMessages,
  contentEditorOverflowMenuMessages,
} from "@/components/content-editor/shared/content-editor-chrome.messages";
import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";

export type ContentEditorQueueFilterSelection = {
  filter: ContentEditorQueueFilter;
  qualifier?: string;
  sort?: ContentEditorQueueSort;
};

/**
 * Applies a quick filter picked from the filter menu or the view strip. Searched tags stay, as
 * the search text does, and a key job's scope stays with them.
 */
function applyQueueFilterSelection(
  selection: ContentEditorQueueFilterSelection,
  {
    queueAdvanced,
    providerKind,
    onQueueFilterChange,
    onQueueFilterQualifierChange,
    onQueueAdvancedChange,
    onQueueSortChange,
  }: {
    queueAdvanced?: ContentEditorAdvancedQueueFilter;
    providerKind?: string | null;
    onQueueFilterChange: (filter: ContentEditorQueueFilter) => void;
    onQueueFilterQualifierChange?: (qualifier: string | undefined) => void;
    onQueueAdvancedChange?: (filter: ContentEditorAdvancedQueueFilter | undefined) => void;
    onQueueSortChange?: (sort: ContentEditorQueueSort) => void;
  },
) {
  const jobId = queueAdvanced?.jobId;
  const kept = isQueueTagSearchEnabled(providerKind) ? includedTagsOnly(queueAdvanced) : undefined;
  onQueueFilterChange(selection.filter);
  onQueueFilterQualifierChange?.(selection.qualifier);
  onQueueAdvancedChange?.(jobId ? { ...kept, jobId } : kept);
  if (selection.sort) {
    onQueueSortChange?.(selection.sort);
  }
}

export function ContentEditorQueueToolbar({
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
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const canEnterSelectionMode = Boolean(onSelectionModeChange);
  const isSelecting = canEnterSelectionMode && selectionMode;
  const showBulkBar = isSelecting && selectedCount > 0;
  const hasActiveFilter =
    queueFilter !== "all" || Boolean(queueFilterQualifier) || !isCatQueueFilterEmpty(queueAdvanced);
  const tagSearchEnabled = isQueueTagSearchEnabled(providerKind);
  // A key job's scope and searched tags show beside the search box, so the button names the
  // quick filter unless other advanced filters are set.
  const shownAdvanced = withoutShownScope(queueAdvanced, tagSearchEnabled);
  const filterButtonMessage = resolveQueueFilterButtonMessage({
    queueFilter,
    queueSort,
    queueAdvanced: shownAdvanced,
  });
  const filterButtonValues = { count: countAdvancedQueueFilterFields(shownAdvanced) };
  // Placeholder reuse or a not-yet-ingested cache hit can keep chrome mounted
  // while the store still holds the previous page — never treat those ids as
  // bulk targets.
  const bulkTargetsReady = !isQueueLoading;
  // A key job's scope rides in the advanced filter; other filter changes keep it.
  const jobId = queueAdvanced?.jobId;
  const keepJobScope = (filter: ContentEditorAdvancedQueueFilter | undefined) =>
    jobId ? { ...filter, jobId } : filter;
  const selectableVisibleCount = bulkTargetsReady ? visibleCount : 0;
  const tagSearch = useContentEditorTagSearch({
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
            size="sm"
            className="text-xs"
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
          <Button
            type="button"
            variant="link"
            size="sm"
            className="text-xs"
            onClick={onDismissNewTaskHint}
          >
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
          actionLocale={bulkActionLocale}
          onBulkCreateTask={onBulkCreateTask}
          onBulkEditTags={onBulkEditTags}
          onDone={() => onSelectionModeChange?.(false)}
        />
      ) : (
        <>
          {onSearchChange ? (
            <div className="relative min-w-0 flex-1 basis-full sm:basis-40">
              {tagSearch.active ? (
                // Tag filters sit in the box as pills before the text, as fields do in a
                // visual workflow's settings.
                <InputGroup size="sm">
                  <InputGroupAddon
                    align="inline-start"
                    className="max-w-[60%] gap-1 overflow-x-auto py-0 ps-2.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                  >
                    <MagnifyingGlassIcon className="size-4 shrink-0 text-muted-foreground" />
                    {tagSearch.chips}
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
                    placeholder={
                      tagSearch.hasTags
                        ? undefined
                        : intl.formatMessage(contentEditorTagSearchMessages.searchPlaceholder)
                    }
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
                <ContentEditorShortcutHint
                  shortcut="searchStrings"
                  className="top-1/2 end-2 -translate-y-1/2"
                />
              )}
              {tagSearch.suggestions}
            </div>
          ) : null}

          {onQueueFilterChange ? (
            <>
              <ContentEditorQueueFilterMenu
                queueFilter={queueFilter}
                queueSort={queueSort}
                queueFilterQualifier={queueFilterQualifier}
                queueAdvanced={queueAdvanced}
                availableQueueFilters={availableQueueFilters}
                availableQueueSorts={availableQueueSorts}
                providerKind={providerKind}
                organizationSlug={organizationSlug}
                projectId={projectId}
                activeLabel={
                  hasActiveFilter || (queueFilter === "all" && queueSort === "untranslated_first")
                    ? intl.formatMessage(filterButtonMessage, filterButtonValues)
                    : undefined
                }
                onSelect={(selection) =>
                  applyQueueFilterSelection(selection, {
                    queueAdvanced,
                    providerKind,
                    onQueueFilterChange,
                    onQueueFilterQualifierChange,
                    onQueueAdvancedChange,
                    onQueueSortChange,
                  })
                }
                onOpenAdvanced={() => setAdvancedOpen(true)}
              />
              <ContentEditorAdvancedQueueFilterDialog
                open={advancedOpen}
                onOpenChange={setAdvancedOpen}
                value={queueAdvanced}
                providerKind={providerKind}
                organizationSlug={organizationSlug}
                projectId={projectId}
                onApply={(filter) => {
                  onQueueFilterChange("all");
                  onQueueFilterQualifierChange?.(undefined);
                  onQueueAdvancedChange?.(keepJobScope(filter));
                }}
              />
            </>
          ) : null}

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
      <ViewToolbarControls className="gap-1.5">
        {extensionControls}
        {canEnterSelectionMode && !showBulkBar ? (
          <ViewToolbarIconButton
            label={intl.formatMessage(contentEditorBulkBarMessages.select)}
            active={isSelecting}
            aria-pressed={isSelecting}
            className="touch-manipulation select-none"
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
          filterLabel={intl.formatMessage(filterButtonMessage, filterButtonValues)}
          onDownloadFilteredView={onDownloadFilteredView}
          isDownloadingFilteredView={isDownloadingFilteredView}
          onImportBilingualFile={onImportBilingualFile}
          isImportingBilingualFile={isImportingBilingualFile}
          findReplace={findReplace}
        />
      </ViewToolbarControls>
    </Box>
  );
}

const BULK_ACTION_LABELS = {
  approve: contentEditorBulkProgressMessages.approve,
  skip: contentEditorBulkProgressMessages.skip,
  hide: contentEditorBulkProgressMessages.hide,
  unhide: contentEditorBulkProgressMessages.unhide,
  lock: contentEditorBulkProgressMessages.lock,
  unlock: contentEditorBulkProgressMessages.unlock,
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
  actionLocale?: string;
  onBulkCreateTask?: () => void;
  onBulkEditTags?: () => void;
  onDone: () => void;
}) {
  const intl = useIntl();
  const language = actionLocale ? formatLocaleDisplayName(intl, actionLocale) : undefined;
  const messages = contentEditorQueuePanelMessages;
  const moreActions = [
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
                className="font-normal"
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
        className="ms-auto"
        onClick={onDone}
        disabled={isBulkActionPending}
      >
        <FormattedMessage {...contentEditorBulkBarMessages.done} />
      </Button>
    </div>
  );
}
