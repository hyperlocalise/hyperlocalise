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
import { ListChecksIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress } from "@/components/ui/operation-progress";
import { ViewToolbarControls, ViewToolbarIconButton } from "@/components/ui/view-toolbar";
import { useHotkeys } from "@/hooks/use-hotkeys";
import type { ContentEditorBulkAction } from "@/packages/content-editor/changing-selected-strings/bulk-actions";
import { contentEditorBulkBarMessages } from "@/packages/content-editor/changing-selected-strings/bulk-actions.messages";
import { ContentEditorBulkBar } from "@/packages/content-editor/changing-selected-strings/bulk-bar";
import type { useContentEditorTagSearch } from "@/packages/content-editor/filtering-strings/tag-search";

import { StringSearch } from "./searching-strings/string-search";
import { fileProgressMessages, stringsToolbarMessages } from "./strings-toolbar.messages";

/** The search, filters and menus above the list, or what to do with the ticked strings. */
export function ContentEditorStringsToolbar({
  savedViews,
  extensionControls,
  search = "",
  onSearchChange,
  isSearching = false,
  tagSearch,
  wholeWord,
  onWholeWordChange,
  regex,
  onRegexChange,
  filterMenu,
  viewMenu,
  moreMenu,
  onShowAllStrings,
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
  onBulkEditLimits,
  onBulkDeleteComments,
  onDismissNewTaskHint,
  isBulkActionPending = false,
  bulkAction = null,
  bulkProgress,
  onStopBulkAction,
  isBulkActionStopping,
  bulkActionLocale,
  isQueueLoading = false,
  isDownloadingFilteredView = false,
  isImportingBilingualFile = false,
  copyTranslationProgress,
}: {
  /** The person's saved views, before the search. */
  savedViews?: ReactNode;
  /** Controls other features contribute, placed before the built-in ones. */
  extensionControls?: ReactNode;
  search?: string;
  onSearchChange?: (value: string) => void;
  isSearching?: boolean;
  /** The parts of `tag:` search, from `useContentEditorTagSearch`. */
  tagSearch?: ReturnType<typeof useContentEditorTagSearch>;
  /** The search finds whole words only. */
  wholeWord?: boolean;
  onWholeWordChange?: (wholeWord: boolean) => void;
  regex?: boolean;
  onRegexChange?: (regex: boolean) => void;
  filterMenu?: ReactNode;
  viewMenu?: ReactNode;
  moreMenu?: ReactNode;
  /** Set while the list has only the strings of one task; called to show every string. */
  onShowAllStrings?: () => void;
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
  onBulkEditLimits?: () => void;
  onBulkDeleteComments?: () => void;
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
  isDownloadingFilteredView?: boolean;
  isImportingBilingualFile?: boolean;
  /** The strings read so far while the whole translation is being copied. */
  copyTranslationProgress?: { completed: number; total?: number } | null;
}) {
  const intl = useIntl();
  const canEnterSelectionMode = Boolean(onSelectionModeChange);
  const isSelecting = canEnterSelectionMode && selectionMode;
  const showBulkBar = isSelecting && selectedCount > 0;
  // Placeholder reuse or a not-yet-ingested cache hit can keep chrome mounted
  // while the store still holds the previous page — never treat those ids as
  // bulk targets.
  const bulkTargetsReady = !isQueueLoading;
  const selectableVisibleCount = bulkTargetsReady ? visibleCount : 0;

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
      {onShowAllStrings ? (
        <ToolbarNotice
          text={<FormattedMessage {...stringsToolbarMessages.keyJobScope} />}
          action={<FormattedMessage {...stringsToolbarMessages.keyJobShowAll} />}
          onAction={onShowAllStrings}
        />
      ) : null}
      {onDismissNewTaskHint && isSelecting && onBulkCreateTask ? (
        <ToolbarNotice
          text={<FormattedMessage {...stringsToolbarMessages.newTaskHint} />}
          action={<FormattedMessage {...stringsToolbarMessages.newTaskHintDismiss} />}
          onAction={onDismissNewTaskHint}
        />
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
          onBulkEditLimits={onBulkEditLimits}
          onBulkDeleteComments={onBulkDeleteComments}
          onDone={() => onSelectionModeChange?.(false)}
        />
      ) : (
        <>
          {savedViews}
          {onSearchChange ? (
            <StringSearch
              search={search}
              onSearchChange={onSearchChange}
              isSearching={isSearching}
              tagSearch={tagSearch}
              wholeWord={wholeWord}
              onWholeWordChange={onWholeWordChange}
              regex={regex}
              onRegexChange={onRegexChange}
            />
          ) : null}

          {filterMenu}

          {isSelecting ? selectAllButton : null}
        </>
      )}

      {isDownloadingFilteredView || isImportingBilingualFile ? (
        <OperationProgress
          layout="inline"
          label={
            <FormattedMessage
              {...(isImportingBilingualFile
                ? fileProgressMessages.importing
                : fileProgressMessages.preparingDownload)}
            />
          }
        />
      ) : null}
      {copyTranslationProgress ? (
        <OperationProgress
          layout="inline"
          label={<FormattedMessage {...fileProgressMessages.copying} />}
          {...copyTranslationProgress}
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
        {viewMenu}
        {moreMenu}
      </ViewToolbarControls>
    </Box>
  );
}

/** A line above the toolbar that says why the list looks as it does, with one thing to do. */
function ToolbarNotice({
  text,
  action,
  onAction,
}: {
  text: ReactNode;
  action: ReactNode;
  onAction: () => void;
}) {
  return (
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
      {text}
      <Button type="button" variant="link" size="xs" onClick={onAction}>
        {action}
      </Button>
    </Box>
  );
}
