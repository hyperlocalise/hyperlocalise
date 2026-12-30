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
import { DownloadSimpleIcon, TrashIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useLayoutEffect, useRef, useState, type ReactElement, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { ScreenshotsIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { EmptyScene } from "@/components/ui/empty-scene";
import { Grid } from "@/components/ui/layout/grid";
import { Rows } from "@/components/ui/layout/rows";
import { ListEnd } from "@/components/ui/list-end";
import { LoadError } from "@/components/ui/load-error";
import { LockedNote } from "@/components/ui/locked";
import { NothingFound } from "@/components/ui/nothing-found";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PageHeader } from "@/components/ui/page-header";
import { PageShell } from "@/components/ui/page-shell";
import { PictureCardSkeleton, PictureGrid } from "@/components/ui/picture-card";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { useRoomBeside } from "@/components/ui/side-panel";
import { Skeleton } from "@/components/ui/skeleton";
import { Text } from "@/components/ui/typography";
import { useRangeSelection } from "@/hooks/use-range-selection";
import type { BulkProgress } from "@/lib/primitives/run-bulk/run-bulk";
import {
  canChangeGalleryItem,
  galleryItemId,
  galleryItemName,
  galleryItemWork,
  type GalleryAttention,
  type GalleryCounts,
  type GalleryItem,
  type GalleryQuery,
  type GalleryUpload,
} from "@/packages/screenshots/describing-screenshots/gallery";
import type {
  ProjectScreenshot,
  ProjectScreenshotMatchStatus,
} from "@/packages/screenshots/describing-screenshots/screenshot";
import {
  MatchStringsDialog,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "@/packages/screenshots/matching-strings/match-strings-dialog";
import type { SavedViews } from "@/packages/workspace/saving-views/saved-views-store";

import { GalleryCard, type ProjectScreenshotMatchOutcome } from "./gallery-card";
import { GalleryFigures, type GalleryCoverage } from "./gallery-figures";
import { GalleryItemMenu } from "./gallery-item-menu";
import { GALLERY_NEXT_KEY, GALLERY_PREVIOUS_KEY, type GalleryPanelProps } from "./gallery-panel";
import { GalleryToolbar } from "./gallery-toolbar";
import { RenameScreenshotDialog } from "./rename-screenshot-dialog";
import { screenshotsPageMessages as messages } from "./screenshots-page.messages";
import { UploadDialog } from "./upload-dialog";
import { UploadQueue } from "./upload-queue";

const SKELETON_CARDS = 8;

export type ProjectScreenshotsBulkRun = {
  action: "match" | "delete";
  progress: BulkProgress;
  isStopping: boolean;
  onStop: () => void;
};

/** What the page gives to the details of the open item. */
export type OpenGalleryItem = Pick<
  GalleryPanelProps,
  "glides" | "onMove" | "canMove" | "onClose"
> & {
  /** The item's menu, with more choices for what shows in the details. */
  menu: (choices?: ReactNode) => ReactNode;
};

export type ScreenshotsPageProps = {
  /** Picks the version branch whose items are listed. */
  branchPicker?: ReactNode;
  branch?: string;
  canManage: boolean;
  isProviderProject: boolean;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  items: GalleryItem[];
  /** Items that match the search and filters. */
  total: number;
  /** Items there are without any search or filter. */
  libraryTotal: number;
  counts: GalleryCounts | null;
  attention: GalleryAttention | null;
  coverage: GalleryCoverage | null;
  isCoverageLoading?: boolean;
  /** Opens the content editor on the strings without a picture. */
  editorLink?: ReactElement;
  /** Items that "Show more" adds. */
  pageSize: number;
  /** Leave it out when every item shows. */
  onShowMore?: () => void;
  isLoadingMore?: boolean;
  /** Says that the next items didn't load. The ones already here stay. */
  moreFailure?: ReactNode;
  query: GalleryQuery;
  onQueryChange: (query: Partial<GalleryQuery>) => void;
  /** The person's saved views, beside those of each kind. */
  savedViews?: SavedViews;
  files: string[];
  /** The item whose details show. */
  openId: string | null;
  onOpenItem: (id: string | null) => void;
  /** Usually a `GalleryPanel`. */
  renderPanel: (item: GalleryItem, open: OpenGalleryItem) => ReactNode;
  /** Opens a screenshot at full size to link strings to it. */
  onTagStrings: (screenshotId: string) => void;
  /** Match status of runs this page knows are going, by screenshot. */
  matchStatusById: Record<string, ProjectScreenshotMatchStatus>;
  /** What the last match of a screenshot found, by screenshot. */
  matchOutcomes?: Record<string, ProjectScreenshotMatchOutcome>;
  /** "Deleted" on the card of the item that was just deleted. */
  deletedMarkAt?: (id: string) => ReactNode;
  /** What the last bulk action did. */
  bulkResult?: SelectionResultState;
  selectedIds: ReadonlySet<string>;
  onSelectedIdsChange: (ids: Set<string>) => void;
  uploads: GalleryUpload[];
  onUploadFiles: (files: File[]) => void;
  onClearUploads: () => void;
  matchAfterUpload: boolean;
  onMatchAfterUploadChange: (value: boolean) => void;
  matchAfterUploadScope: ProjectScreenshotMatchScope;
  onMatchAfterUploadScopeChange: (scope: ProjectScreenshotMatchScope) => void;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onMatch: (screenshotIds: string[], scope: ProjectScreenshotMatchScope) => Promise<void>;
  /** The match or delete running over several items, if any. */
  bulkRun: ProjectScreenshotsBulkRun | null;
  onDownload: (screenshotIds: string[]) => void;
  /** How many screenshots the zip being prepared holds; 0 when there is none. */
  downloadingCount: number;
  /** Shown in the bar for the selected items. */
  downloadFailure?: ReactNode;
  /** Rejects with the reason when the name was not saved; the dialog stays open. */
  onRename: (screenshotId: string, name: string) => Promise<void>;
  isRenaming: boolean;
  onDelete: (items: GalleryItem[]) => Promise<void>;
};

/** A project's images, HTML previews and videos in one gallery, and what each one needs. */
export function ScreenshotsPage(props: ScreenshotsPageProps) {
  const intl = useIntl();
  if (props.isProviderProject) {
    return (
      <PageShell>
        <PageHeader
          title={intl.formatMessage(messages.title)}
          titleVisibility="visible"
          description={<FormattedMessage {...messages.providerUnavailable} />}
        />
      </PageShell>
    );
  }
  return <Gallery {...props} />;
}

function Gallery({
  branchPicker,
  branch,
  canManage,
  isLoading,
  isError,
  onRetry,
  items,
  total,
  libraryTotal,
  counts,
  attention,
  coverage,
  isCoverageLoading = false,
  editorLink,
  pageSize,
  onShowMore,
  isLoadingMore = false,
  moreFailure,
  query,
  onQueryChange,
  savedViews,
  files,
  openId,
  onOpenItem,
  renderPanel,
  onTagStrings,
  matchStatusById,
  matchOutcomes,
  deletedMarkAt,
  bulkResult,
  selectedIds,
  onSelectedIdsChange,
  uploads,
  onUploadFiles,
  onClearUploads,
  matchAfterUpload,
  onMatchAfterUploadChange,
  matchAfterUploadScope,
  onMatchAfterUploadScopeChange,
  onSearchKeys,
  onMatch,
  bulkRun,
  onDownload,
  downloadingCount,
  downloadFailure,
  onRename,
  isRenaming,
  onDelete,
}: ScreenshotsPageProps) {
  const intl = useIntl();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [matchTarget, setMatchTarget] = useState<string[] | null>(null);
  const [isEditingUploadScope, setIsEditingUploadScope] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectScreenshot | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<GalleryItem[] | null>(null);
  const [panelGlides, setPanelGlides] = useState(false);
  const byPointerRef = useRef(false);
  const gridRef = useRef<HTMLUListElement>(null);

  const isMatching = bulkRun?.action === "match";
  const isDeleting = bulkRun?.action === "delete";
  const bulkProgress = bulkRun
    ? {
        label: (
          <FormattedMessage
            {...(isDeleting ? messages.deletingLabel : messages.matchStartingLabel)}
          />
        ),
        ...bulkRun.progress,
        isStopping: bulkRun.isStopping,
        // One item is one request, so there is nothing left to stop.
        onStop: bulkRun.progress.total > 1 ? bulkRun.onStop : undefined,
      }
    : null;
  const downloadProgress =
    downloadingCount > 0 ? (
      <OperationProgress
        layout="inline"
        label={
          <FormattedMessage {...messages.downloadPreparing} values={{ count: downloadingCount }} />
        }
      />
    ) : null;

  // Everyone may download screenshots, but captures can only be deleted.
  const canSelect = (item: GalleryItem) =>
    item.type === "screenshot" || canChangeGalleryItem(item, canManage);
  const selectableIds = items
    .filter((item) => canSelect(item) && !deletedMarkAt?.(galleryItemId(item)))
    .map(galleryItemId);
  const selectedItems = items.filter((item) => selectedIds.has(galleryItemId(item)));
  const selectedScreenshotIds = selectedItems
    .filter((item) => item.type === "screenshot")
    .map(galleryItemId);
  const isMixed = selectedScreenshotIds.length < selectedItems.length;
  const allSelected = selectableIds.length > 0 && selectableIds.every((id) => selectedIds.has(id));
  const setSelected = (ids: readonly string[], checked: boolean) => {
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    onSelectedIdsChange(next);
  };
  const select = useRangeSelection({
    ids: selectableIds,
    selectedCount: selectedIds.size,
    onSelect: setSelected,
  });

  const openIndex = openId ? items.findIndex((item) => galleryItemId(item) === openId) : -1;
  const openItem = items[openIndex];
  const beside = useRoomBeside() && Boolean(openItem);
  const cardOf = (id: string | null) =>
    [...(gridRef.current?.children ?? [])].find(
      (card) => card instanceof HTMLElement && card.dataset.pictureId === id,
    );
  const open = (id: string | null, isStep = false) => {
    setPanelGlides(!isStep && byPointerRef.current && !beside);
    onOpenItem(id);
    // Closing leaves the keyboard on the card.
    if (!id) {
      cardOf(openId)
        ?.querySelector<HTMLElement>("button[aria-expanded]")
        ?.focus({ preventScroll: true });
    }
  };
  const step = (by: -1 | 1) => {
    const next = items[openIndex === -1 ? 0 : openIndex + by];
    if (next) open(galleryItemId(next), true);
  };
  // The cards move closer together when the details open, so the open one can leave the view.
  const openCardRef = useRef(cardOf);
  openCardRef.current = cardOf;
  useLayoutEffect(() => {
    if (openId) openCardRef.current(openId)?.scrollIntoView({ block: "nearest" });
  }, [openId, beside]);
  useShortcutGroup({
    id: "screenshots",
    label: intl.formatMessage(messages.title),
    priority: SHORTCUT_PRIORITY.page,
    shortcuts: [
      {
        id: "next",
        label: intl.formatMessage(messages.panelNext),
        keys: GALLERY_NEXT_KEY,
        repeat: true,
        run: () => step(1),
      },
      {
        id: "previous",
        label: intl.formatMessage(messages.panelPrevious),
        keys: GALLERY_PREVIOUS_KEY,
        repeat: true,
        run: () => step(-1),
      },
      ...(openItem
        ? [
            {
              id: "close",
              label: intl.formatMessage(messages.panelClose),
              keys: "esc",
              run: () => open(null),
            },
          ]
        : []),
    ],
  });

  const matchStatusOf = (item: GalleryItem) =>
    item.type === "screenshot"
      ? (matchStatusById[item.screenshot.id] ?? item.screenshot.activeMatchProcess?.status ?? null)
      : null;
  const menuOf = (item: GalleryItem, choices?: { onOpen?: () => void; more?: ReactNode }) => (
    <GalleryItemMenu
      item={item}
      canChange={canChangeGalleryItem(item, canManage)}
      isBusy={bulkRun !== null}
      isMatching={matchStatusOf(item) !== null}
      onOpen={choices?.onOpen}
      onTagStrings={() => onTagStrings(galleryItemId(item))}
      onRename={() => (item.type === "screenshot" ? setRenameTarget(item.screenshot) : undefined)}
      onMatch={() => setMatchTarget([galleryItemId(item)])}
      onDelete={() => setDeleteTarget([item])}
    >
      {choices?.more}
    </GalleryItemMenu>
  );

  const isEmpty = !isLoading && !isError && libraryTotal === 0 && items.length === 0;
  const uploadButton = (
    <Button onClick={() => setIsUploadOpen(true)}>
      <UploadSimpleIcon />
      <FormattedMessage {...messages.uploadButton} />
    </Button>
  );

  return (
    <PageShell
      spacing="2u"
      data-testid={isLoading || isError ? undefined : "page-project-screenshots"}
    >
      <PageHeader
        title={intl.formatMessage(messages.title)}
        // The toolbar has it otherwise.
        controls={isEmpty ? branchPicker : undefined}
      />

      {canManage ? (
        <>
          <UploadDialog
            branch={branch}
            open={isUploadOpen && !isEditingUploadScope}
            onOpenChange={setIsUploadOpen}
            onUploadFiles={(added) => {
              setIsUploadOpen(false);
              onUploadFiles(added);
            }}
            matchAfterUpload={matchAfterUpload}
            onMatchAfterUploadChange={onMatchAfterUploadChange}
            matchAfterUploadScope={matchAfterUploadScope}
            onEditScope={() => setIsEditingUploadScope(true)}
          />
          {uploads.length > 0 ? (
            <UploadQueue uploads={uploads} onClearUploads={onClearUploads} />
          ) : null}
        </>
      ) : null}

      {isEmpty ? (
        <Empty frame="dashed">
          <EmptyHeader>
            <EmptyScene scene="pictures" />
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage
                {...(canManage ? messages.emptyDescription : messages.emptyReadOnlyDescription)}
              />
            </EmptyDescription>
          </EmptyHeader>
          {canManage ? <EmptyContent>{uploadButton}</EmptyContent> : null}
        </Empty>
      ) : (
        <>
          {isError ? null : (
            <GalleryFigures
              coverage={coverage}
              attention={attention}
              isLoading={isLoading || isCoverageLoading}
              editorLink={editorLink}
              onShow={(filter) =>
                onQueryChange({ kind: "all", filter, source: "all", sourcePath: null, search: "" })
              }
            />
          )}

          <GalleryToolbar
            query={query}
            onQueryChange={onQueryChange}
            files={files}
            counts={counts}
            savedViews={savedViews}
            branchPicker={branchPicker}
            actions={
              canManage ? uploadButton : isLoading ? <Skeleton shape="control" width={24} /> : null
            }
          />

          {canManage || isLoading || isError ? null : (
            <LockedNote kind="viewOnly">
              <FormattedMessage {...messages.viewOnly} />
            </LockedNote>
          )}
          {selectedIds.size === 0 ? downloadProgress : null}

          <Grid columns={beside ? ["fill", "23rem"] : 1} spacing="2u" alignY="start">
            <Rows
              spacing="2u"
              minWidth="0"
              onPointerDownCapture={() => {
                byPointerRef.current = true;
              }}
              onKeyDownCapture={() => {
                byPointerRef.current = false;
              }}
            >
              {isError ? (
                <LoadError
                  title={<FormattedMessage {...messages.loadFailed} />}
                  onRetry={onRetry}
                />
              ) : isLoading ? (
                <PictureGrid busy>
                  {Array.from({ length: SKELETON_CARDS }, (_, index) => (
                    <PictureCardSkeleton key={index} />
                  ))}
                </PictureGrid>
              ) : items.length === 0 ? (
                <NothingFound
                  things="screenshots"
                  frame="dashed"
                  query={query.search}
                  isFiltered={
                    query.kind !== "all" ||
                    query.filter !== "all" ||
                    query.source !== "all" ||
                    query.sourcePath !== null
                  }
                  onClearSearch={() => onQueryChange({ search: "" })}
                  onClearFilters={() =>
                    onQueryChange({ kind: "all", filter: "all", source: "all", sourcePath: null })
                  }
                />
              ) : (
                <PictureGrid ref={gridRef}>
                  {items.map((item) => {
                    const id = galleryItemId(item);
                    const isOpen = item === openItem;
                    return (
                      <GalleryCard
                        key={id}
                        item={item}
                        isOpen={isOpen}
                        isSelected={selectedIds.has(id)}
                        canSelect={canSelect(item)}
                        isBulkRunning={bulkRun !== null}
                        matchStatus={matchStatusOf(item)}
                        matchOutcome={matchOutcomes?.[id] ?? null}
                        deletedMark={deletedMarkAt?.(id)}
                        onSelectedChange={(checked, shiftKey) => select(id, checked, shiftKey)}
                        onOpen={() => open(isOpen ? null : id)}
                        menu={menuOf(item, { onOpen: () => open(id) })}
                      />
                    );
                  })}
                </PictureGrid>
              )}

              {isLoading || isError ? null : (
                <ListEnd
                  things="screenshots"
                  shown={items.length}
                  total={total}
                  step={pageSize}
                  onShowMore={onShowMore}
                  isLoadingMore={isLoadingMore}
                />
              )}
              {isLoading || isError ? null : moreFailure}
            </Rows>
            {openItem
              ? renderPanel(openItem, {
                  glides: panelGlides,
                  onMove: step,
                  canMove: { previous: openIndex > 0, next: openIndex < items.length - 1 },
                  onClose: () => open(null),
                  menu: (more) => menuOf(openItem, { more }),
                })
              : null}
          </Grid>

          <SelectionBar
            count={selectedIds.size}
            total={selectableIds.length}
            failure={downloadFailure}
            result={bulkResult}
            note={downloadProgress}
            scope={total > items.length ? "loaded" : "list"}
            allSelected={allSelected}
            onSelectAll={() => setSelected(selectableIds, true)}
            onClear={() => onSelectedIdsChange(new Set())}
            // The dialogs show the progress of what they start.
            busy={bulkRun !== null}
            progress={matchTarget === null && deleteTarget === null ? bulkProgress : null}
          >
            {canManage && selectedScreenshotIds.length > 0 ? (
              <SelectionBarAction
                // oxlint-disable-next-line hyperlocalise/ai-button-cost -- Matching uses no AI credit.
                icon={<UnicornIcon />}
                onClick={() => setMatchTarget(selectedScreenshotIds)}
              >
                <FormattedMessage
                  {...(isMixed ? messages.matchSelectedImages : messages.matchSelected)}
                  values={{ count: selectedScreenshotIds.length }}
                />
              </SelectionBarAction>
            ) : null}
            {selectedScreenshotIds.length > 0 ? (
              <SelectionBarAction
                icon={<DownloadSimpleIcon />}
                disabled={downloadingCount > 0}
                onClick={() => onDownload(selectedScreenshotIds)}
              >
                <FormattedMessage
                  {...(isMixed ? messages.downloadSelectedImages : messages.downloadSelected)}
                  values={{ count: selectedScreenshotIds.length }}
                />
              </SelectionBarAction>
            ) : null}
            {canManage ? (
              <SelectionBarAction
                icon={<TrashIcon />}
                destructive
                disabled={selectedItems.length === 0}
                onClick={() => setDeleteTarget(selectedItems)}
              >
                <FormattedMessage {...messages.deleteSelected} />
              </SelectionBarAction>
            ) : null}
          </SelectionBar>
        </>
      )}

      {matchTarget ? (
        <MatchStringsDialog
          open
          mode="match"
          screenshotCount={matchTarget.length}
          files={files}
          initialScope={{ kind: "project" }}
          isSubmitting={isMatching}
          progress={
            isMatching ? (
              bulkProgress ? (
                <OperationProgress layout="block" {...bulkProgress} />
              ) : null
            ) : null
          }
          onSearchKeys={onSearchKeys}
          onConfirm={(scope) => {
            void onMatch(matchTarget, scope).finally(() => setMatchTarget(null));
          }}
          onOpenChange={(open) => {
            if (!open && !isMatching) setMatchTarget(null);
          }}
        />
      ) : null}

      {isEditingUploadScope ? (
        <MatchStringsDialog
          open
          mode="upload"
          screenshotCount={0}
          files={files}
          initialScope={matchAfterUploadScope}
          onSearchKeys={onSearchKeys}
          onConfirm={(scope) => {
            onMatchAfterUploadScopeChange(scope);
            setIsEditingUploadScope(false);
          }}
          onOpenChange={setIsEditingUploadScope}
        />
      ) : null}

      {renameTarget ? (
        <RenameScreenshotDialog
          key={renameTarget.id}
          initialName={renameTarget.name?.trim() || renameTarget.filename}
          isSaving={isRenaming}
          onCancel={() => setRenameTarget(null)}
          onSave={async (name) => {
            await onRename(renameTarget.id, name);
            setRenameTarget(null);
          }}
        />
      ) : null}

      <DeleteDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null);
        }}
        title={
          <FormattedMessage
            {...messages.deleteTitle}
            values={{ count: deleteTarget?.length ?? 0 }}
          />
        }
        description={
          <FormattedMessage
            {...messages.deleteDescription}
            values={{
              bindings: (deleteTarget ?? []).reduce(
                (sum, item) => sum + galleryItemWork(item).strings,
                0,
              ),
            }}
          />
        }
        confirmLabel={
          <FormattedMessage
            {...messages.deleteConfirm}
            values={{ count: deleteTarget?.length ?? 0 }}
          />
        }
        pending={isDeleting}
        onConfirm={() => {
          const target = deleteTarget ?? [];
          void onDelete(target).finally(() => setDeleteTarget(null));
        }}
      >
        <DeleteDialogAffected
          title={
            <FormattedMessage
              {...messages.deleteList}
              values={{ count: deleteTarget?.length ?? 0 }}
            />
          }
          items={(deleteTarget ?? []).map((item) => ({
            id: galleryItemId(item),
            name: (
              <>
                <bdi>{galleryItemName(item) || intl.formatMessage(messages.untitled)}</bdi>
                <Text tagName="span" display="block" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.bindingCount}
                    values={{ count: galleryItemWork(item).strings }}
                  />
                </Text>
              </>
            ),
          }))}
          icon={ScreenshotsIcon}
        />
        {isDeleting && bulkProgress ? <OperationProgress layout="block" {...bulkProgress} /> : null}
      </DeleteDialog>
    </PageShell>
  );
}
