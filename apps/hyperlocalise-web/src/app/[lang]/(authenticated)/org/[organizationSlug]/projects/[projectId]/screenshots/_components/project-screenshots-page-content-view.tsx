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
import { useRef, useState, type DragEvent, type ReactNode } from "react";
import {
  CheckCircleIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  EyeIcon,
  FunnelSimpleIcon,
  MagnifyingGlassIcon,
  SparkleIcon,
  GitBranchIcon,
  ImagesIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { PageHeader } from "../../../../_components/workspace-resource-shared";
import { cn } from "@/lib/primitives/cn";
import type { BulkProgress } from "@/lib/primitives/run-bulk/run-bulk";
import type { ProjectScreenshotUploadRow } from "@/lib/visual-context/project-screenshot-uploads";
import {
  PROJECT_SCREENSHOT_SOURCES,
  type ProjectScreenshot,
  type ProjectScreenshotFilter,
  type ProjectScreenshotMatchStatus,
  type ProjectScreenshotSort,
  type ProjectScreenshotSource,
} from "@/lib/visual-context/project-screenshots.types";
import { List, ListItem } from "@/components/ui/list";
import { Row } from "@/components/ui/layout/row";

import { ProjectPageShell } from "../../_components/project-page-shell";
import {
  ProjectScreenshotsMatchDialog,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "./project-screenshots-match-dialog";
import { projectScreenshotsPageContentMessages as messages } from "./project-screenshots-page-content.messages";

const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp";
const SKELETON_CARDS = 6;
const SCREENSHOT_GRID = "grid gap-x-4 gap-y-5 sm:grid-cols-2 xl:grid-cols-3";
// Shared by the cards and their placeholders, so the grid keeps its height when it loads.
// Every row has a fixed height and never wraps.
const CARD_CLASS = "relative flex flex-col overflow-hidden rounded-xl border bg-card";
const CARD_PREVIEW_CLASS = "relative aspect-[16/10] bg-muted";
const CARD_DETAILS_CLASS = "flex flex-col gap-1.5 p-3";
const CARD_NAME_ROW_CLASS = "flex h-8 min-w-0 items-center justify-between gap-2";
const CARD_STRINGS_ROW_CLASS = "flex h-6 min-w-0 items-center gap-2";
const CARD_ORIGIN_ROW_CLASS =
  "flex h-5 min-w-0 items-center gap-x-1.5 text-xs text-muted-foreground";

export type ProjectScreenshotsQueryState = {
  search: string;
  sort: ProjectScreenshotSort;
  filter: ProjectScreenshotFilter | "all";
  source: ProjectScreenshotSource | "all";
  sourcePath: string | null;
};

export const DEFAULT_PROJECT_SCREENSHOTS_QUERY: ProjectScreenshotsQueryState = {
  search: "",
  sort: "newest",
  filter: "all",
  source: "all",
  sourcePath: null,
};

export type ProjectScreenshotsBulkRun = {
  action: "match" | "delete";
  progress: BulkProgress;
  isStopping: boolean;
  onStop: () => void;
};

export type ProjectScreenshotsPageContentViewProps = {
  /** How many strings have a screenshot; shown above the screenshots. */
  coverageCard?: ReactNode;
  /** HTML previews and other versioned captures, listed above the screenshots. */
  capturesSection?: ReactNode;
  /** Picks the version branch whose screenshots are listed; shown in the page header. */
  branchPicker?: ReactNode;
  branch?: string;
  /** Opens the screenshot full screen, in edit mode for people who can manage. */
  onOpenScreenshot?: (screenshotId: string) => void;
  canManage: boolean;
  isProviderProject: boolean;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
  screenshots: ProjectScreenshot[];
  total: number;
  offset: number;
  pageSize: number;
  onOffsetChange: (offset: number) => void;
  query: ProjectScreenshotsQueryState;
  onQueryChange: (query: Partial<ProjectScreenshotsQueryState>) => void;
  files: string[];
  /** Match status of runs this page knows are going, by screenshot id. */
  matchStatusById: Record<string, ProjectScreenshotMatchStatus>;
  selectedIds: ReadonlySet<string>;
  onSelectedIdsChange: (ids: Set<string>) => void;
  uploads: ProjectScreenshotUploadRow[];
  onUploadFiles: (files: File[]) => void;
  onClearUploads: () => void;
  matchAfterUpload: boolean;
  onMatchAfterUploadChange: (value: boolean) => void;
  matchAfterUploadScope: ProjectScreenshotMatchScope;
  onMatchAfterUploadScopeChange: (scope: ProjectScreenshotMatchScope) => void;
  onSearchKeys: (search: string, signal: AbortSignal) => Promise<ProjectScreenshotKeyOption[]>;
  onMatch: (screenshotIds: string[], scope: ProjectScreenshotMatchScope) => Promise<void>;
  /** The match or delete running over several screenshots, if any. */
  bulkRun: ProjectScreenshotsBulkRun | null;
  onDownload: (screenshotIds: string[]) => void;
  isDownloading: boolean;
  /** Resolves true once saved; the dialog stays open after a failure. */
  onRename: (screenshotId: string, name: string) => Promise<boolean>;
  isRenaming: boolean;
  onDelete: (screenshotIds: string[]) => Promise<void>;
};

function screenshotName(screenshot: ProjectScreenshot, intl: IntlShape) {
  return screenshot.name?.trim() || screenshot.filename || intl.formatMessage(messages.untitled);
}

function sourceLabel(source: ProjectScreenshotSource, intl: IntlShape) {
  switch (source) {
    case "upload":
      return intl.formatMessage(messages.sourceUpload);
    case "figma":
      return intl.formatMessage(messages.sourceFigma);
    case "api":
      return intl.formatMessage(messages.sourceApi);
    case "capture":
      return intl.formatMessage(messages.sourceCapture);
  }
}

function uploadStatusLabel(row: ProjectScreenshotUploadRow, intl: IntlShape) {
  switch (row.status) {
    case "queued":
      return intl.formatMessage(messages.uploadQueued);
    case "uploading":
      return intl.formatMessage(messages.uploadUploading);
    case "done":
      return intl.formatMessage(messages.uploadDone);
    case "failed":
      if (row.failure === "too_large") return intl.formatMessage(messages.uploadTooLarge);
      if (row.failure === "invalid_type") return intl.formatMessage(messages.uploadInvalidType);
      return row.message || intl.formatMessage(messages.uploadGenericError);
  }
}

function hasActiveFilters(query: ProjectScreenshotsQueryState) {
  return (
    query.search.trim() !== "" ||
    query.filter !== "all" ||
    query.source !== "all" ||
    query.sourcePath !== null
  );
}

export function ProjectScreenshotsPageContentView(props: ProjectScreenshotsPageContentViewProps) {
  const {
    coverageCard,
    capturesSection,
    branchPicker,
    branch,
    onOpenScreenshot,
    canManage,
    isProviderProject,
    isLoading,
    isError,
    onRetry,
    screenshots,
    total,
    offset,
    pageSize,
    onOffsetChange,
    query,
    onQueryChange,
    files,
    matchStatusById,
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
    isDownloading,
    onRename,
    isRenaming,
    onDelete,
  } = props;
  const intl = useIntl();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [matchTarget, setMatchTarget] = useState<string[] | null>(null);
  const [isEditingUploadScope, setIsEditingUploadScope] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectScreenshot | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectScreenshot[] | null>(null);

  const isMatching = bulkRun?.action === "match";
  const isDeleting = bulkRun?.action === "delete";
  const renderBulkProgress = (layout: "inline" | "block") =>
    bulkRun ? (
      <OperationProgress
        layout={layout}
        label={
          <FormattedMessage
            {...(isDeleting ? messages.deletingLabel : messages.matchStartingLabel)}
          />
        }
        {...bulkRun.progress}
        isStopping={bulkRun.isStopping}
        // One screenshot is one request, so there is nothing left to stop.
        onStop={bulkRun.progress.total > 1 ? bulkRun.onStop : undefined}
      />
    ) : null;

  const selectedOnPage = screenshots.filter((screenshot) => selectedIds.has(screenshot.id));
  const allOnPageSelected = screenshots.length > 0 && selectedOnPage.length === screenshots.length;
  const toggleSelected = (id: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    onSelectedIdsChange(next);
  };
  const toggleAllOnPage = () => {
    const next = new Set(selectedIds);
    for (const screenshot of screenshots) {
      if (allOnPageSelected) {
        next.delete(screenshot.id);
      } else {
        next.add(screenshot.id);
      }
    }
    onSelectedIdsChange(next);
  };
  if (isProviderProject) {
    return (
      <ProjectPageShell>
        <PageHeader
          title={intl.formatMessage(messages.title)}
          titleVisibility="visible"
          description={<FormattedMessage {...messages.providerUnavailable} />}
        />
      </ProjectPageShell>
    );
  }

  const showEmptyProject = !isLoading && !isError && total === 0 && !hasActiveFilters(query);
  const openUpload = () => setIsUploadOpen(true);
  const uploadButton = (
    <Button onClick={openUpload}>
      <UploadSimpleIcon />
      <FormattedMessage {...messages.uploadButton} />
    </Button>
  );

  return (
    <ProjectPageShell
      className="gap-5"
      data-testid={isLoading || isError ? undefined : "page-project-screenshots"}
    >
      <PageHeader
        title={intl.formatMessage(messages.title)}
        titleVisibility="visible"
        description={<FormattedMessage {...messages.description} />}
        actions={
          <>
            {branchPicker}
            {canManage && showEmptyProject ? null : (
              <HeaderActionSlot>
                {canManage ? (
                  uploadButton
                ) : isLoading ? (
                  <Skeleton shape="control" />
                ) : isError ? null : (
                  <ViewOnlyButton />
                )}
              </HeaderActionSlot>
            )}
          </>
        }
      />

      {!showEmptyProject ? coverageCard : null}

      {canManage ? (
        <>
          <UploadDialog
            branch={branch}
            open={isUploadOpen && !isEditingUploadScope}
            onOpenChange={setIsUploadOpen}
            onUploadFiles={(files) => {
              setIsUploadOpen(false);
              onUploadFiles(files);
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

      {capturesSection}

      {showEmptyProject ? (
        <Empty className="min-h-80 border bg-muted">
          <EmptyHeader>
            <EmptyMedia variant="icon" className="bg-primary-muted text-primary">
              <ImagesIcon />
            </EmptyMedia>
            <EmptyTitle>
              <FormattedMessage {...messages.emptyTitle} />
            </EmptyTitle>
            <EmptyDescription>
              {canManage ? (
                <FormattedMessage {...messages.emptyDescription} />
              ) : (
                <FormattedMessage {...messages.emptyReadOnlyDescription} />
              )}
            </EmptyDescription>
          </EmptyHeader>
          {canManage ? <EmptyContent>{uploadButton}</EmptyContent> : null}
        </Empty>
      ) : (
        <>
          <Toolbar query={query} onQueryChange={onQueryChange} files={files} />

          {bulkRun !== null || (!isError && (screenshots.length > 0 || selectedIds.size > 0)) ? (
            <div
              className={cn(
                "flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 text-sm",
                (selectedIds.size > 0 || bulkRun !== null) &&
                  "rounded-lg border border-primary/20 bg-primary-muted px-3 py-2",
              )}
            >
              {screenshots.length > 0 ? (
                <label className="flex items-center gap-2">
                  <Checkbox
                    checked={allOnPageSelected}
                    disabled={bulkRun !== null}
                    indeterminate={selectedOnPage.length > 0 && !allOnPageSelected}
                    onCheckedChange={toggleAllOnPage}
                    aria-label={intl.formatMessage(messages.selectAll)}
                  />
                  {selectedIds.size === 0 ? (
                    <span className="text-muted-foreground">
                      <FormattedMessage {...messages.selectAll} />
                    </span>
                  ) : null}
                </label>
              ) : null}
              {selectedIds.size > 0 ? (
                <>
                  <span className="font-medium text-primary">
                    <FormattedMessage {...messages.selected} values={{ count: selectedIds.size }} />
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={bulkRun !== null}
                    onClick={() => onSelectedIdsChange(new Set())}
                  >
                    <FormattedMessage {...messages.clearSelection} />
                  </Button>
                </>
              ) : null}
              {/* A retry from the toast runs with no dialog open, and maybe nothing selected. */}
              {matchTarget === null && deleteTarget === null ? renderBulkProgress("inline") : null}
              {selectedIds.size > 0 ? (
                <>
                  <div className="ms-auto flex flex-wrap items-center gap-2">
                    {canManage ? (
                      <Button
                        size="sm"
                        disabled={bulkRun !== null}
                        onClick={() => setMatchTarget([...selectedIds])}
                      >
                        <SparkleIcon />
                        <FormattedMessage {...messages.matchSelected} />
                      </Button>
                    ) : null}
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={isDownloading}
                      onClick={() => onDownload([...selectedIds])}
                    >
                      {isDownloading ? <Spinner /> : <DownloadSimpleIcon />}
                      <FormattedMessage {...messages.downloadSelected} />
                    </Button>
                    {canManage ? (
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={selectedOnPage.length === 0 || bulkRun !== null}
                        onClick={() => setDeleteTarget(selectedOnPage)}
                      >
                        <FormattedMessage {...messages.deleteSelected} />
                      </Button>
                    ) : null}
                  </div>
                </>
              ) : (
                <span className="ms-auto text-muted-foreground">
                  <FormattedMessage {...messages.total} values={{ count: total }} />
                </span>
              )}
            </div>
          ) : isLoading ? (
            <SelectionRowSkeleton />
          ) : null}

          {isError ? (
            <Empty className="min-h-72 border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon" className="bg-destructive-muted text-destructive">
                  <WarningCircleIcon />
                </EmptyMedia>
                <EmptyTitle>
                  <FormattedMessage {...messages.loadFailed} />
                </EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button onClick={onRetry}>
                  <FormattedMessage {...messages.retry} />
                </Button>
              </EmptyContent>
            </Empty>
          ) : isLoading ? (
            <div className={SCREENSHOT_GRID} aria-busy="true">
              {Array.from({ length: SKELETON_CARDS }, (_, index) => (
                <ScreenshotCardSkeleton key={index} />
              ))}
            </div>
          ) : screenshots.length === 0 ? (
            <Empty className="min-h-72 border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <FunnelSimpleIcon />
                </EmptyMedia>
                <EmptyTitle>
                  <FormattedMessage {...messages.noResultsTitle} />
                </EmptyTitle>
                <EmptyDescription>
                  <FormattedMessage {...messages.noResultsDescription} />
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  variant="outline"
                  onClick={() =>
                    onQueryChange({ search: "", filter: "all", source: "all", sourcePath: null })
                  }
                >
                  <FormattedMessage {...messages.clearFilters} />
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <ul className={SCREENSHOT_GRID}>
              {screenshots.map((screenshot) => (
                <ScreenshotCard
                  key={screenshot.id}
                  screenshot={screenshot}
                  canManage={canManage}
                  isSelected={selectedIds.has(screenshot.id)}
                  isBulkRunning={bulkRun !== null}
                  matchStatus={
                    matchStatusById[screenshot.id] ?? screenshot.activeMatchProcess?.status ?? null
                  }
                  onToggleSelected={() => toggleSelected(screenshot.id)}
                  onOpen={onOpenScreenshot ? () => onOpenScreenshot(screenshot.id) : undefined}
                  onRename={() => setRenameTarget(screenshot)}
                  onMatch={() => setMatchTarget([screenshot.id])}
                  onDelete={() => setDeleteTarget([screenshot])}
                />
              ))}
            </ul>
          )}

          {total > pageSize ? (
            <div className="flex items-center justify-end gap-2 text-sm">
              <span className="text-muted-foreground">
                <FormattedMessage
                  {...messages.pageRange}
                  values={{
                    from: Math.min(offset + 1, total),
                    to: Math.min(offset + pageSize, total),
                    total,
                  }}
                />
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={offset === 0}
                onClick={() => onOffsetChange(Math.max(0, offset - pageSize))}
              >
                <FormattedMessage {...messages.previousPage} />
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={offset + pageSize >= total}
                onClick={() => onOffsetChange(offset + pageSize)}
              >
                <FormattedMessage {...messages.nextPage} />
              </Button>
            </div>
          ) : null}
        </>
      )}

      {matchTarget ? (
        <ProjectScreenshotsMatchDialog
          open
          mode="match"
          screenshotCount={matchTarget.length}
          files={files}
          initialScope={{ kind: "project" }}
          isSubmitting={isMatching}
          progress={isMatching ? renderBulkProgress("block") : null}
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
        <ProjectScreenshotsMatchDialog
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
        <RenameDialog
          key={renameTarget.id}
          initialName={screenshotName(renameTarget, intl)}
          isSaving={isRenaming}
          onCancel={() => setRenameTarget(null)}
          onSave={(name) => {
            void onRename(renameTarget.id, name).then((saved) => {
              if (saved) setRenameTarget(null);
            });
          }}
        />
      ) : null}

      <AlertDialog
        open={deleteTarget !== null}
        onOpenChange={(open) => {
          if (!open && !isDeleting) setDeleteTarget(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage
                {...messages.deleteTitle}
                values={{ count: deleteTarget?.length ?? 0 }}
              />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage
                {...messages.deleteDescription}
                values={{
                  bindings: (deleteTarget ?? []).reduce(
                    (sum, screenshot) =>
                      sum + screenshot.manualBindingsCount + screenshot.autoBindingsCount,
                    0,
                  ),
                }}
              />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <List variant="divided" density="compact" size="small" maxHeight="small">
            {deleteTarget?.map((screenshot) => (
              <ListItem key={screenshot.id}>
                <Row spacing="1.5u" alignX="spaceBetween" alignY="start">
                  <span className="min-w-0 truncate">{screenshotName(screenshot, intl)}</span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    <FormattedMessage
                      {...messages.bindingCount}
                      values={{
                        count: screenshot.manualBindingsCount + screenshot.autoBindingsCount,
                      }}
                    />
                  </span>
                </Row>
              </ListItem>
            ))}
          </List>
          {isDeleting ? renderBulkProgress("block") : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={() => {
                const target = deleteTarget ?? [];
                void onDelete(target.map((screenshot) => screenshot.id)).finally(() =>
                  setDeleteTarget(null),
                );
              }}
            >
              <FormattedMessage {...messages.deleteConfirm} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ProjectPageShell>
  );
}

/** Always as large as the Upload button, whatever fills it, so the header never moves. */
function HeaderActionSlot({ children }: { children: ReactNode }) {
  return (
    <div data-slot="screenshots-header-action" className="grid *:[grid-area:1/1]">
      <span aria-hidden="true" className={cn(buttonVariants(), "invisible")}>
        <UploadSimpleIcon />
        <FormattedMessage {...messages.uploadButton} />
      </span>
      {children}
    </div>
  );
}

function ViewOnlyButton() {
  return (
    <Popover>
      <PopoverTrigger render={<Button variant="outline" />}>
        <EyeIcon />
        <FormattedMessage {...messages.viewOnly} />
      </PopoverTrigger>
      <PopoverContent align="end">
        <p>
          <FormattedMessage {...messages.readOnlyNotice} />
        </p>
      </PopoverContent>
    </Popover>
  );
}

function SelectionRowSkeleton() {
  return (
    <div
      data-slot="screenshots-selection-skeleton"
      aria-hidden="true"
      className="flex min-h-8 items-center gap-2"
    >
      <Skeleton shape="tile" size={4} />
      <Skeleton shape="tile" height={3.5} width={28} />
      <Skeleton shape="tile" height={3.5} width={24} align="end" />
    </div>
  );
}

function ScreenshotCardSkeleton() {
  return (
    <div data-slot="screenshot-card-skeleton" aria-hidden="true" className={CARD_CLASS}>
      <div className={CARD_PREVIEW_CLASS}>
        <Skeleton shape="square" width="full" height="full" />
      </div>
      <div className={CARD_DETAILS_CLASS}>
        <div className={CARD_NAME_ROW_CLASS}>
          <Skeleton shape="tile" height={4} width="2/5" />
          <Skeleton shape="tile" size={5} />
        </div>
        <div className={CARD_STRINGS_ROW_CLASS}>
          <Skeleton shape="tile" height={3.5} width="1/4" />
        </div>
        <div className={CARD_ORIGIN_ROW_CLASS}>
          <Skeleton shape="tile" height={3} width="3/5" />
        </div>
      </div>
    </div>
  );
}

function UploadDialog({
  branch,
  open,
  onOpenChange,
  onUploadFiles,
  matchAfterUpload,
  onMatchAfterUploadChange,
  matchAfterUploadScope,
  onEditScope,
}: {
  branch?: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUploadFiles: (files: File[]) => void;
  matchAfterUpload: boolean;
  onMatchAfterUploadChange: (value: boolean) => void;
  matchAfterUploadScope: ProjectScreenshotMatchScope;
  onEditScope: () => void;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) onUploadFiles(files);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) setIsDragging(false);
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="lg" scroll="content" spacing="2u">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.uploadButton} />
          </DialogTitle>
          <DialogDescription>
            {branch ? (
              <FormattedMessage
                {...messages.uploadToBranch}
                values={{ branch: <code>{branch}</code> }}
              />
            ) : (
              <FormattedMessage {...messages.uploadDialogDescription} />
            )}
          </DialogDescription>
        </DialogHeader>
        <div
          onDragOver={(event) => {
            event.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null))
              setIsDragging(false);
          }}
          onDrop={onDrop}
          className={cn(
            "flex flex-col items-center gap-2 rounded-xl border border-dashed bg-muted px-6 py-6 text-center transition-colors",
            isDragging && "border-primary bg-primary-muted",
          )}
        >
          <span className="grid size-11 place-items-center rounded-lg bg-primary-muted text-primary">
            <UploadSimpleIcon className="size-5" />
          </span>
          <p className="font-medium">
            <FormattedMessage {...messages.dropTitle} />
          </p>
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.dropHint} />
          </p>
          <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
            <FormattedMessage {...messages.chooseFiles} />
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept={ACCEPTED_IMAGE_TYPES}
            multiple
            hidden
            aria-label={intl.formatMessage(messages.uploadButton)}
            onChange={(event) => {
              const files = [...(event.target.files ?? [])];
              event.target.value = "";
              if (files.length > 0) onUploadFiles(files);
            }}
          />
        </div>

        <div className="flex flex-col gap-2 border-t pt-4 text-sm">
          <label className="flex items-start gap-2">
            <Checkbox
              className="mt-0.5"
              checked={matchAfterUpload}
              onCheckedChange={(checked) => onMatchAfterUploadChange(checked === true)}
            />
            <span className="flex flex-col gap-1">
              <span className="font-medium">
                <FormattedMessage {...messages.matchAfterUpload} />
              </span>
              <span className="text-muted-foreground">
                <FormattedMessage {...messages.uploadMatchHelp} />
              </span>
            </span>
          </label>
          {matchAfterUpload ? (
            <div className="ms-6 flex flex-wrap items-center gap-2">
              <span className="min-w-0 break-all text-muted-foreground">
                <MatchScopeSummary scope={matchAfterUploadScope} />
              </span>
              <Button size="xs" variant="outline" onClick={onEditScope}>
                <FormattedMessage {...messages.changeScope} />
              </Button>
            </div>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function UploadQueue({
  uploads,
  onClearUploads,
}: {
  uploads: ProjectScreenshotUploadRow[];
  onClearUploads: () => void;
}) {
  const intl = useIntl();
  const done = uploads.filter((row) => row.status === "done").length;
  const failed = uploads.filter((row) => row.status === "failed").length;
  const isBusy = done + failed < uploads.length;
  const summary = intl.formatMessage(messages.uploadsTitle, { done, total: uploads.length });

  return (
    <section
      aria-label={intl.formatMessage(messages.uploadQueueTitle)}
      className="overflow-hidden rounded-xl border bg-card text-card-foreground md:fixed md:end-6 md:bottom-6 md:z-20 md:w-96 md:shadow-raised"
    >
      <div className="flex flex-col gap-2 border-b px-4 py-3">
        <div className="flex justify-between gap-2">
          <h2 className="font-semibold">
            <FormattedMessage {...messages.uploadQueueTitle} />
          </h2>
          {!isBusy ? (
            <Button size="xs" variant="ghost" onClick={onClearUploads}>
              <FormattedMessage {...messages.clearUploads} />
            </Button>
          ) : null}
        </div>
        <p className="text-xs text-muted-foreground" aria-live="polite">
          {summary}
          {failed > 0 ? (
            <span className="text-destructive">
              {" · "}
              <FormattedMessage {...messages.uploadsFailedCount} values={{ failed }} />
            </span>
          ) : null}
        </p>
        <progress
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary"
          aria-label={summary}
          value={done}
          max={uploads.length}
        />
      </div>
      <List variant="divided" density="compact" size="small" maxHeight="medium">
        {uploads.map((row) => (
          <ListItem key={row.id}>
            <div className="flex items-center justify-between gap-3 px-4">
              <div className="min-w-0">
                <p className="truncate font-medium" title={row.name}>
                  {row.name}
                </p>
                {row.status === "failed" ? (
                  <p className="text-xs text-destructive">{uploadStatusLabel(row, intl)}</p>
                ) : null}
              </div>
              <Badge
                variant={
                  row.status === "failed"
                    ? "destructive"
                    : row.status === "done"
                      ? "success"
                      : row.status === "uploading"
                        ? "default"
                        : "secondary"
                }
              >
                {row.status === "uploading" ? <Spinner /> : null}
                {row.status === "done" ? <CheckCircleIcon /> : null}
                {row.status === "failed" ? <WarningCircleIcon /> : null}
                {row.status === "failed"
                  ? intl.formatMessage(messages.uploadFailed)
                  : uploadStatusLabel(row, intl)}
              </Badge>
            </div>
          </ListItem>
        ))}
      </List>
    </section>
  );
}

function MatchScopeSummary({ scope }: { scope: ProjectScreenshotMatchScope }) {
  switch (scope.kind) {
    case "project":
      return <FormattedMessage {...messages.matchScopeSummaryProject} />;
    case "file":
      return (
        <FormattedMessage {...messages.matchScopeSummaryFile} values={{ file: scope.sourcePath }} />
      );
    case "keys":
      return (
        <FormattedMessage
          {...messages.matchScopeSummaryKeys}
          values={{ count: scope.keys.length }}
        />
      );
  }
}

function Toolbar({
  query,
  onQueryChange,
  files,
}: {
  query: ProjectScreenshotsQueryState;
  onQueryChange: (query: Partial<ProjectScreenshotsQueryState>) => void;
  files: string[];
}) {
  const intl = useIntl();
  const sortItems: Array<{ value: ProjectScreenshotSort; label: string }> = [
    { value: "newest", label: intl.formatMessage(messages.sortNewest) },
    { value: "oldest", label: intl.formatMessage(messages.sortOldest) },
    { value: "name", label: intl.formatMessage(messages.sortName) },
    { value: "most_strings", label: intl.formatMessage(messages.sortMostStrings) },
    { value: "fewest_strings", label: intl.formatMessage(messages.sortFewestStrings) },
  ];
  const filterItems: Array<{ value: ProjectScreenshotsQueryState["filter"]; label: string }> = [
    { value: "all", label: intl.formatMessage(messages.filterAll) },
    { value: "unbound", label: intl.formatMessage(messages.filterUnbound) },
    { value: "auto_matches", label: intl.formatMessage(messages.filterAutoMatches) },
  ];
  const sourceItems: Array<{ value: ProjectScreenshotsQueryState["source"]; label: string }> = [
    { value: "all", label: intl.formatMessage(messages.sourceAll) },
    ...PROJECT_SCREENSHOT_SOURCES.map((source) => ({
      value: source,
      label: sourceLabel(source, intl),
    })),
  ];
  const fileItems = [
    { value: "", label: intl.formatMessage(messages.fileAll) },
    ...files.map((file) => ({ value: file, label: file })),
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="relative w-full sm:w-72">
        <MagnifyingGlassIcon className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          value={query.search}
          onChange={(event) => onQueryChange({ search: event.target.value })}
          placeholder={intl.formatMessage(messages.searchPlaceholder)}
          aria-label={intl.formatMessage(messages.searchLabel)}
          className="ps-9"
        />
      </div>
      <LabeledSelect
        label={intl.formatMessage(messages.filterLabel)}
        value={query.filter}
        items={filterItems}
        onChange={(filter) => onQueryChange({ filter })}
      />
      <LabeledSelect
        label={intl.formatMessage(messages.sourceLabel)}
        value={query.source}
        items={sourceItems}
        onChange={(source) => onQueryChange({ source })}
      />
      {files.length > 0 ? (
        <LabeledSelect
          label={intl.formatMessage(messages.fileLabel)}
          value={query.sourcePath ?? ""}
          items={fileItems}
          onChange={(sourcePath) => onQueryChange({ sourcePath: sourcePath || null })}
          className="max-w-64"
        />
      ) : null}
      <LabeledSelect
        label={intl.formatMessage(messages.sortLabel)}
        value={query.sort}
        items={sortItems}
        onChange={(sort) => onQueryChange({ sort })}
        className="ms-auto"
      />
    </div>
  );
}

function LabeledSelect<T extends string>({
  label,
  value,
  items,
  onChange,
  className,
}: {
  label: string;
  value: T;
  items: Array<{ value: T; label: string }>;
  onChange: (value: T) => void;
  className?: string;
}) {
  return (
    <Select
      value={value}
      items={items}
      onValueChange={(next) => {
        const match = items.find((item) => item.value === next);
        if (match) onChange(match.value);
      }}
    >
      <SelectTrigger
        size="sm"
        aria-label={label}
        className={cn("w-auto max-w-full min-w-24", className)}
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} label={item.label}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ScreenshotCard({
  screenshot,
  canManage,
  isSelected,
  isBulkRunning,
  matchStatus,
  onToggleSelected,
  onOpen,
  onRename,
  onMatch,
  onDelete,
}: {
  screenshot: ProjectScreenshot;
  canManage: boolean;
  isSelected: boolean;
  isBulkRunning: boolean;
  matchStatus: ProjectScreenshotMatchStatus | null;
  onToggleSelected: () => void;
  onOpen?: () => void;
  onRename: () => void;
  onMatch: () => void;
  onDelete: () => void;
}) {
  const intl = useIntl();
  const name = screenshotName(screenshot, intl);
  const date = intl.formatDate(screenshot.createdAt, { dateStyle: "medium" });
  const added = screenshot.createdBy?.name
    ? intl.formatMessage(messages.addedBy, { name: screenshot.createdBy.name, date })
    : intl.formatMessage(messages.addedAt, { date });
  const boundTotal = screenshot.manualBindingsCount + screenshot.autoBindingsCount;
  const matchStatusLabel = intl.formatMessage(
    matchStatus === "queued" ? messages.statusMatchQueued : messages.statusMatching,
  );

  return (
    <li
      data-testid="project-screenshot"
      className={cn("group", CARD_CLASS, isSelected && "border-primary ring-1 ring-primary")}
    >
      <div className={CARD_PREVIEW_CLASS}>
        {/* Out of flow: a tall image would otherwise stretch the preview past 16:10. */}
        {/* Signed object-storage URLs; next/image would proxy and cache them past expiry. */}
        <button
          type="button"
          className="absolute inset-0 block size-full cursor-zoom-in p-5 sm:p-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default"
          onClick={onOpen}
          disabled={!onOpen}
          aria-label={intl.formatMessage(canManage ? messages.openEditMode : messages.openViewer, {
            name,
          })}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={screenshot.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-contain"
          />
        </button>
        <div className="absolute start-2 top-2 flex rounded bg-background/90 p-1">
          <Checkbox
            checked={isSelected}
            disabled={isBulkRunning}
            onCheckedChange={onToggleSelected}
            aria-label={intl.formatMessage(messages.selectScreenshot, { name })}
          />
        </div>
      </div>
      <div className={CARD_DETAILS_CLASS}>
        <div className={CARD_NAME_ROW_CLASS}>
          <p className="truncate text-sm font-semibold" title={name}>
            {name}
          </p>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="ghost"
                  aria-label={intl.formatMessage(messages.actionsFor, { name })}
                />
              }
            >
              <DotsThreeIcon weight="bold" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem
                onClick={() => window.open(screenshot.imageUrl, "_blank", "noopener,noreferrer")}
              >
                <FormattedMessage {...messages.openImage} />
              </DropdownMenuItem>
              {screenshot.figmaUrl ? (
                <DropdownMenuItem
                  onClick={() =>
                    window.open(screenshot.figmaUrl ?? "", "_blank", "noopener,noreferrer")
                  }
                >
                  <FormattedMessage {...messages.openInFigma} />
                </DropdownMenuItem>
              ) : null}
              {canManage ? (
                <>
                  <DropdownMenuItem onClick={onRename}>
                    <FormattedMessage {...messages.rename} />
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={onMatch}
                    disabled={isBulkRunning || matchStatus !== null}
                  >
                    <FormattedMessage {...messages.matchOne} />
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    disabled={isBulkRunning}
                    onClick={onDelete}
                  >
                    <FormattedMessage {...messages.deleteOne} />
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
        <div className={CARD_STRINGS_ROW_CLASS}>
          {boundTotal === 0 ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.noStrings} />
            </Badge>
          ) : null}
          {screenshot.manualBindingsCount > 0 ? (
            <span className="shrink-0 text-sm">
              <FormattedMessage
                {...messages.manualCount}
                values={{ count: screenshot.manualBindingsCount }}
              />
            </span>
          ) : null}
          {screenshot.autoBindingsCount > 0 ? (
            <Badge variant="warning">
              <FormattedMessage
                {...messages.autoCount}
                values={{ count: screenshot.autoBindingsCount }}
              />
            </Badge>
          ) : null}
          {matchStatus ? (
            <p
              className="ms-auto flex min-w-0 items-center gap-1.5 text-xs font-medium text-info"
              role="status"
              title={matchStatusLabel}
            >
              <Spinner className="size-3 shrink-0" />
              <span className="truncate">{matchStatusLabel}</span>
            </p>
          ) : null}
        </div>
        <div className={CARD_ORIGIN_ROW_CLASS}>
          <span className="shrink-0">{sourceLabel(screenshot.source, intl)}</span>
          <span aria-hidden="true">·</span>
          <span className="truncate" title={added}>
            {added}
          </span>
          {screenshot.branchName ? (
            <Badge variant="outline" title={screenshot.branchName}>
              <GitBranchIcon data-icon="inline-start" />
              <span className="max-w-24 truncate">{screenshot.branchName}</span>
            </Badge>
          ) : null}
        </div>
      </div>
    </li>
  );
}

function RenameDialog({
  initialName,
  isSaving,
  onCancel,
  onSave,
}: {
  initialName: string;
  isSaving: boolean;
  onCancel: () => void;
  onSave: (name: string) => void;
}) {
  const intl = useIntl();
  const [name, setName] = useState(initialName);
  const trimmed = name.trim();

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onCancel();
      }}
    >
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (trimmed) onSave(trimmed);
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <FormattedMessage {...messages.renameTitle} />
            </DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={name}
            maxLength={256}
            onChange={(event) => setName(event.target.value)}
            aria-label={intl.formatMessage(messages.renameLabel)}
          />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" disabled={!trimmed || isSaving}>
              {isSaving ? <Spinner /> : null}
              <FormattedMessage {...messages.renameSave} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
