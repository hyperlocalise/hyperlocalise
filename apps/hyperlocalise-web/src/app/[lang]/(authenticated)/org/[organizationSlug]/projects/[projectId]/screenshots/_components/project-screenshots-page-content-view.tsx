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
import { useFailureNotice } from "@/components/ui/failure-notice";
import { ProjectFilesIcon, ScreenshotsIcon } from "@/components/ui/app-icons";
import { Grid } from "@/components/ui/layout/grid";
import { VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES } from "@/packages/strings/describing-strings/visual-context";
import { Rows } from "@/components/ui/layout/rows";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import { LoadError } from "@/components/ui/load-error";
import { FileDropArea } from "@/components/ui/file-drop-area";
import { useState, type ReactNode } from "react";
import {
  CheckCircleIcon,
  DotsThreeIcon,
  DownloadSimpleIcon,
  EyeIcon,
  FunnelSimpleIcon,
  GitBranchIcon,
  LinkIcon,
  TrashIcon,
  UploadSimpleIcon,
  WarningCircleIcon,
} from "@phosphor-icons/react";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { DeleteDialog, DeleteDialogAffected } from "@/components/ui/delete-dialog";
import { Badge } from "@/components/ui/badge";
import { StatusBadge, type StatusKind } from "@/components/ui/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { SelectionResultState } from "@/components/ui/selection-result";
import { SelectionBar, SelectionBarAction } from "@/components/ui/selection-bar";
import { useRangeSelection } from "@/hooks/use-range-selection";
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
import { EmptyScene } from "@/components/ui/empty-scene";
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
import { PageHeader } from "@/components/ui/page-header";
import {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarFilterCategory,
} from "@/components/ui/view-toolbar";
import { activeFiltersOf } from "@/components/ui/view-toolbar-filter-values";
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
import { SearchField } from "@/components/ui/search-field";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { ProjectPageShell } from "../../_components/project-page-shell";
import {
  ProjectScreenshotsMatchDialog,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "./project-screenshots-match-dialog";
import { projectScreenshotsPageContentMessages as messages } from "./project-screenshots-page-content.messages";

const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp";
const SKELETON_CARDS = 6;
// Shared by the cards and their placeholders, so the grid keeps its height when it loads.
// Every row has a fixed height and never wraps.
const CARD_CLASS = "relative flex flex-col overflow-hidden rounded-xl border bg-card";
const CARD_ROW_CLASSES = {
  name: "h-8 justify-between gap-2",
  strings: "h-6 gap-2",
  origin: "h-5 gap-x-1.5 text-xs text-muted-foreground",
} as const;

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

export type ProjectScreenshotMatchOutcome =
  | { status: "matched"; count: number }
  | { status: "failed" };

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
  /** The person's saved views, above the search and filters. */
  savedViews?: ReactNode;
  files: string[];
  /** Match status of runs this page knows are going, by screenshot id. */
  matchStatusById: Record<string, ProjectScreenshotMatchStatus>;
  /** What the last match of a screenshot found, by screenshot. */
  matchOutcomes?: Record<string, ProjectScreenshotMatchOutcome>;
  /** "Deleted" on the card of the screenshot that was just deleted. */
  deletedMarkAt?: (screenshotId: string) => ReactNode;
  /** What the last bulk action did. */
  bulkResult?: SelectionResultState;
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
  /** How many screenshots the zip being prepared holds; 0 when there is none. */
  downloadingCount: number;
  /** Shown in the bar for the selected screenshots. */
  downloadFailure?: ReactNode;
  /** Rejects with the reason when the name was not saved; the dialog stays open. */
  onRename: (screenshotId: string, name: string) => Promise<void>;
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

const UPLOAD_STATUS_KINDS = {
  queued: "queued",
  uploading: "running",
  done: "done",
  failed: "failed",
} as const satisfies Record<ProjectScreenshotUploadRow["status"], StatusKind>;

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
    savedViews,
    files,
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
  } = props;
  const intl = useIntl();
  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [matchTarget, setMatchTarget] = useState<string[] | null>(null);
  const [isEditingUploadScope, setIsEditingUploadScope] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectScreenshot | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectScreenshot[] | null>(null);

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
        // One screenshot is one request, so there is nothing left to stop.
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

  const selectedOnPage = screenshots.filter((screenshot) => selectedIds.has(screenshot.id));
  const allOnPageSelected = screenshots.length > 0 && selectedOnPage.length === screenshots.length;
  const setSelected = (ids: readonly string[], checked: boolean) => {
    const next = new Set(selectedIds);
    for (const id of ids) {
      if (checked) next.add(id);
      else next.delete(id);
    }
    onSelectedIdsChange(next);
  };
  const pageIds = screenshots
    .filter((screenshot) => !deletedMarkAt?.(screenshot.id))
    .map((screenshot) => screenshot.id);
  const select = useRangeSelection({
    ids: pageIds,
    selectedCount: selectedIds.size,
    onSelect: setSelected,
  });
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
      spacing="3u"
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
        <Empty frame="dashed">
          <EmptyHeader>
            <EmptyScene scene="pictures" />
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
          <Rows spacing="1.5u">
            {savedViews}
            <Toolbar query={query} onQueryChange={onQueryChange} files={files} />
          </Rows>

          {!isError && screenshots.length > 0 ? (
            <div className="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-2 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={allOnPageSelected || (selectedOnPage.length > 0 && "indeterminate")}
                  disabled={bulkRun !== null}
                  onCheckedChange={() => setSelected(pageIds, !allOnPageSelected)}
                  aria-label={intl.formatMessage(messages.selectAll)}
                />
                <Text tagName="span" tone="subtle" size="inherit">
                  <FormattedMessage {...messages.selectAll} />
                </Text>
              </label>
              {selectedIds.size === 0 ? downloadProgress : null}
              <Box tagName="span" pushToEnd textTone="subtle">
                <FormattedMessage {...messages.total} values={{ count: total }} />
              </Box>
            </div>
          ) : isLoading ? (
            <SelectionRowSkeleton />
          ) : null}

          {isError ? (
            <LoadError title={<FormattedMessage {...messages.loadFailed} />} onRetry={onRetry} />
          ) : isLoading ? (
            <Grid
              columns={{ base: 1, small: 2, extraLarge: 3 }}
              spacingX="2u"
              spacingY="2u"
              aria-busy="true"
            >
              {Array.from({ length: SKELETON_CARDS }, (_, index) => (
                <ScreenshotCardSkeleton key={index} />
              ))}
            </Grid>
          ) : screenshots.length === 0 ? (
            <Empty frame="dashed">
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
            <Grid
              tagName="ul"
              role="list"
              columns={{ base: 1, small: 2, extraLarge: 3 }}
              spacingX="2u"
              spacingY="2u"
            >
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
                  matchOutcome={matchOutcomes?.[screenshot.id] ?? null}
                  deletedMark={deletedMarkAt?.(screenshot.id)}
                  onSelectedChange={(checked, shiftKey) => select(screenshot.id, checked, shiftKey)}
                  onOpen={onOpenScreenshot ? () => onOpenScreenshot(screenshot.id) : undefined}
                  onRename={() => setRenameTarget(screenshot)}
                  onMatch={() => setMatchTarget([screenshot.id])}
                  onDelete={() => setDeleteTarget([screenshot])}
                />
              ))}
            </Grid>
          )}

          {total > pageSize ? (
            <Row spacing="1u" alignX="end" alignY="center" textSize="small" width="auto">
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage
                  {...messages.pageRange}
                  values={{
                    from: Math.min(offset + 1, total),
                    to: Math.min(offset + pageSize, total),
                    total,
                  }}
                />
              </Text>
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
            </Row>
          ) : null}

          <SelectionBar
            count={selectedIds.size}
            total={screenshots.length}
            failure={downloadFailure}
            result={bulkResult}
            scope={total > screenshots.length ? "page" : "list"}
            allSelected={allOnPageSelected}
            onSelectAll={() => setSelected(pageIds, true)}
            onClear={() => onSelectedIdsChange(new Set())}
            // The dialogs show the progress of what they start.
            busy={bulkRun !== null}
            progress={matchTarget === null && deleteTarget === null ? bulkProgress : null}
          >
            {downloadProgress}
            {canManage ? (
              <SelectionBarAction
                icon={<UnicornIcon />}
                onClick={() => setMatchTarget([...selectedIds])}
              >
                <FormattedMessage {...messages.matchSelected} />
              </SelectionBarAction>
            ) : null}
            <SelectionBarAction
              icon={<DownloadSimpleIcon />}
              disabled={downloadingCount > 0}
              onClick={() => onDownload([...selectedIds])}
            >
              <FormattedMessage {...messages.downloadSelected} />
            </SelectionBarAction>
            {canManage ? (
              <SelectionBarAction
                icon={<TrashIcon />}
                destructive
                disabled={selectedOnPage.length === 0}
                onClick={() => setDeleteTarget(selectedOnPage)}
              >
                <FormattedMessage {...messages.deleteSelected} />
              </SelectionBarAction>
            ) : null}
          </SelectionBar>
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
                (sum, screenshot) =>
                  sum + screenshot.manualBindingsCount + screenshot.autoBindingsCount,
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
          void onDelete(target.map((screenshot) => screenshot.id)).finally(() =>
            setDeleteTarget(null),
          );
        }}
      >
        <DeleteDialogAffected
          title={
            <FormattedMessage
              {...messages.deleteList}
              values={{ count: deleteTarget?.length ?? 0 }}
            />
          }
          items={(deleteTarget ?? []).map((screenshot) => ({
            id: screenshot.id,
            name: (
              <>
                <bdi>{screenshotName(screenshot, intl)}</bdi>
                <Text tagName="span" display="block" size="xsmall" tone="subtle">
                  <FormattedMessage
                    {...messages.bindingCount}
                    values={{
                      count: screenshot.manualBindingsCount + screenshot.autoBindingsCount,
                    }}
                  />
                </Text>
              </>
            ),
          }))}
          icon={ScreenshotsIcon}
        />
        {isDeleting && bulkProgress ? <OperationProgress layout="block" {...bulkProgress} /> : null}
      </DeleteDialog>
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
        <Text size="inherit">
          <FormattedMessage {...messages.readOnlyNotice} />
        </Text>
      </PopoverContent>
    </Popover>
  );
}

function SelectionRowSkeleton() {
  return (
    <Box
      data-testid="screenshots-selection-skeleton"
      aria-hidden="true"
      display="flex"
      minHeight="control"
      alignY="center"
      spacing="1u"
    >
      <Skeleton shape="tile" size={4} />
      <Skeleton shape="tile" height={3.5} width={28} />
      <Skeleton shape="tile" height={3.5} width={24} align="end" />
    </Box>
  );
}

function CardPreview({ children }: { children: ReactNode }) {
  return <div className="relative aspect-[16/10] bg-muted">{children}</div>;
}

function CardRow({ kind, children }: { kind: keyof typeof CARD_ROW_CLASSES; children: ReactNode }) {
  return <div className={cn("flex min-w-0 items-center", CARD_ROW_CLASSES[kind])}>{children}</div>;
}

function ScreenshotCardSkeleton() {
  return (
    <div data-slot="screenshot-card-skeleton" aria-hidden="true" className={CARD_CLASS}>
      <CardPreview>
        <Skeleton shape="square" width="full" height="full" />
      </CardPreview>
      <Box display="flex" flexDirection="column" spacing="1u" padding="1.5u">
        <CardRow kind="name">
          <Skeleton shape="tile" height={4} width="2/5" />
          <Skeleton shape="tile" size={5} />
        </CardRow>
        <CardRow kind="strings">
          <Skeleton shape="tile" height={3.5} width="1/4" />
        </CardRow>
        <CardRow kind="origin">
          <Skeleton shape="tile" height={3} width="3/5" />
        </CardRow>
      </Box>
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
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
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
        <FileDropArea
          accept={ACCEPTED_IMAGE_TYPES}
          maxSize={VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES}
          multiple
          // The dialog closes, and the list of uploads says why a file was refused.
          includeRefused
          title={<FormattedMessage {...messages.dropTitle} />}
          hint={<FormattedMessage {...messages.dropHint} />}
          onFiles={onUploadFiles}
        />

        <Box
          display="flex"
          flexDirection="column"
          spacing="1u"
          border="top"
          paddingTop="2u"
          textSize="small"
        >
          <label className="flex items-start gap-2">
            <Checkbox
              align="text"
              checked={matchAfterUpload}
              onCheckedChange={(checked) => onMatchAfterUploadChange(checked === true)}
            />
            <Rows tagName="span" spacing="0.5u">
              <Text tagName="span" weight="medium" size="inherit">
                <FormattedMessage {...messages.matchAfterUpload} />
              </Text>
              <Text tagName="span" tone="subtle" size="inherit">
                <FormattedMessage {...messages.uploadMatchHelp} />
              </Text>
            </Rows>
          </label>
          {matchAfterUpload ? (
            <Box display="flex" flexWrap="wrap" alignY="center" spacing="1u" paddingStart="3u">
              <Text tagName="span" minWidth="0" breakBehavior="all" tone="subtle" size="inherit">
                <MatchScopeSummary scope={matchAfterUploadScope} />
              </Text>
              <Button size="xs" variant="outline" onClick={onEditScope}>
                <FormattedMessage {...messages.changeScope} />
              </Button>
            </Box>
          ) : null}
        </Box>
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
      className="overflow-hidden rounded-xl border bg-card text-card-foreground md:fixed md:end-6 md:bottom-6 md:z-notice md:w-96 md:shadow-raised"
    >
      <Box
        display="flex"
        flexDirection="column"
        spacing="1u"
        border="bottom"
        paddingX="2u"
        paddingY="1.5u"
      >
        <Row spacing="1u" alignX="spaceBetween">
          <Title tagName="h2" typographyRole="card-title">
            <FormattedMessage {...messages.uploadQueueTitle} />
          </Title>
          {!isBusy ? (
            <Button size="xs" variant="ghost" onClick={onClearUploads}>
              <FormattedMessage {...messages.clearUploads} />
            </Button>
          ) : null}
        </Row>
        <Text size="xsmall" tone="subtle" aria-live="polite">
          {summary}
          {failed > 0 ? (
            <Text tagName="span" tone="critical" size="inherit">
              {" · "}
              <FormattedMessage {...messages.uploadsFailedCount} values={{ failed }} />
            </Text>
          ) : null}
        </Text>
        <progress
          className="h-1.5 w-full overflow-hidden rounded-full bg-secondary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-secondary [&::-webkit-progress-value]:bg-primary"
          aria-label={summary}
          value={done}
          max={uploads.length}
        />
      </Box>
      <List variant="divided" density="compact" size="small" maxHeight="medium">
        {uploads.map((row) => (
          <ListItem key={row.id}>
            <Box display="flex" alignY="center" alignX="spaceBetween" spacing="1.5u" paddingX="2u">
              <Box minWidth="0">
                <Tooltip whenTruncated>
                  <TooltipTrigger render={<Text lineClamp={1} weight="medium" size="inherit" />}>
                    {row.name}
                  </TooltipTrigger>
                  <TooltipContent>{row.name}</TooltipContent>
                </Tooltip>
                {row.status === "failed" ? (
                  <Text size="xsmall" tone="critical">
                    {uploadStatusLabel(row, intl)}
                  </Text>
                ) : null}
              </Box>
              <StatusBadge status={UPLOAD_STATUS_KINDS[row.status]}>
                {row.status === "failed"
                  ? intl.formatMessage(messages.uploadFailed)
                  : uploadStatusLabel(row, intl)}
              </StatusBadge>
            </Box>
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

type ScreenshotFilterField = "strings" | "source" | "file";

function filterCategories(
  intl: IntlShape,
  files: readonly string[],
): ViewToolbarFilterCategory<ScreenshotFilterField>[] {
  return [
    {
      id: "strings",
      label: intl.formatMessage(messages.stringsLabel),
      icon: <LinkIcon className="size-4" aria-hidden />,
      choice: "one",
      options: [
        { value: "unbound", label: intl.formatMessage(messages.filterUnbound) },
        { value: "auto_matches", label: intl.formatMessage(messages.filterAutoMatches) },
      ],
    },
    {
      id: "source",
      label: intl.formatMessage(messages.sourceLabel),
      icon: <UploadSimpleIcon className="size-4" aria-hidden />,
      choice: "one",
      options: PROJECT_SCREENSHOT_SOURCES.map((source) => ({
        value: source,
        label: sourceLabel(source, intl),
      })),
    },
    ...(files.length > 0
      ? [
          {
            id: "file" as const,
            label: intl.formatMessage(messages.fileLabel),
            icon: <ProjectFilesIcon className="size-4" aria-hidden />,
            choice: "one" as const,
            options: files.map((file) => ({ value: file, label: file })),
          },
        ]
      : []),
  ];
}

/** What the query becomes with a field's value, or without one. */
function queryWith(
  field: ScreenshotFilterField,
  value: string | null,
): Partial<ProjectScreenshotsQueryState> {
  switch (field) {
    case "strings":
      return { filter: (value ?? "all") as ProjectScreenshotsQueryState["filter"] };
    case "source":
      return { source: (value ?? "all") as ProjectScreenshotsQueryState["source"] };
    case "file":
      return { sourcePath: value };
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
  const categories = filterCategories(intl, files);
  const selected = {
    strings: query.filter === "all" ? [] : [query.filter],
    source: query.source === "all" ? [] : [query.source],
    file: query.sourcePath ? [query.sourcePath] : [],
  };
  const activeFilters = activeFiltersOf(categories, selected);
  const onToggleValue = (field: ScreenshotFilterField, value: string) =>
    onQueryChange(queryWith(field, selected[field][0] === value ? null : value));

  return (
    <Rows spacing="1u">
      <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false}>
        <SearchField
          pageSearch
          width="large"
          value={query.search}
          onValueChange={(search) => onQueryChange({ search })}
          label={intl.formatMessage(messages.searchLabel)}
          placeholder={intl.formatMessage(messages.searchPlaceholder)}
        />
        <Row spacing="1u" pushToEnd alignY="center" width="auto">
          <ViewToolbarFilterMenu<ScreenshotFilterField>
            categories={categories}
            selectedValues={selected}
            onToggleValue={onToggleValue}
            activeCount={activeFilters.length}
          />
          <Select
            value={query.sort}
            items={sortItems}
            onValueChange={(next) => {
              const sort = sortItems.find((item) => item.value === next)?.value;
              if (sort) onQueryChange({ sort });
            }}
          >
            <SelectTrigger size="sm" aria-label={intl.formatMessage(messages.sortLabel)}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {sortItems.map((item) => (
                <SelectItem key={item.value} value={item.value} label={item.label}>
                  {item.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Row>
      </Row>
      <ViewToolbarActiveFilters<ScreenshotFilterField>
        filters={activeFilters}
        categories={categories}
        selectedValues={selected}
        onToggleValue={onToggleValue}
        onRemove={(field) => onQueryChange(queryWith(field, null))}
        onClearAll={() => onQueryChange({ filter: "all", source: "all", sourcePath: null })}
        variant="page"
      />
    </Rows>
  );
}

function ScreenshotCard({
  screenshot,
  canManage,
  isSelected,
  isBulkRunning,
  matchStatus,
  matchOutcome,
  deletedMark,
  onSelectedChange,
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
  matchOutcome: ProjectScreenshotMatchOutcome | null;
  /** The screenshot is gone: the card only says so. */
  deletedMark: ReactNode;
  onSelectedChange: (selected: boolean, shiftKey: boolean) => void;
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
      <CardPreview>
        {/* Out of flow: a tall image would otherwise stretch the preview past 16:10. */}
        {/* Signed object-storage URLs; next/image would proxy and cache them past expiry. */}
        <button
          type="button"
          className="absolute inset-0 block size-full cursor-zoom-in p-5 sm:p-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default"
          onClick={onOpen}
          disabled={!onOpen || Boolean(deletedMark)}
          aria-label={intl.formatMessage(canManage ? messages.openEditMode : messages.openViewer, {
            name,
          })}
        >
          <img
            src={screenshot.imageUrl}
            alt=""
            loading="lazy"
            decoding="async"
            className="size-full object-contain"
          />
        </button>
        <div className="absolute start-2 top-2 flex rounded-sm bg-background/90 p-1">
          <Checkbox
            checked={isSelected}
            disabled={isBulkRunning || Boolean(deletedMark)}
            onCheckedChange={(checked, { shiftKey }) =>
              onSelectedChange(checked === true, shiftKey)
            }
            aria-label={intl.formatMessage(messages.selectScreenshot, { name })}
          />
        </div>
      </CardPreview>
      <Box display="flex" flexDirection="column" spacing="1u" padding="1.5u">
        <CardRow kind="name">
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text lineClamp={1} size="small" weight="medium" />}>
              {name}
            </TooltipTrigger>
            <TooltipContent>{name}</TooltipContent>
          </Tooltip>
          {deletedMark ?? (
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
          )}
        </CardRow>
        <CardRow kind="strings">
          {boundTotal === 0 ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.noStrings} />
            </Badge>
          ) : null}
          {screenshot.manualBindingsCount > 0 ? (
            <Text tagName="span" flexSize="fixed" size="small">
              <FormattedMessage
                {...messages.manualCount}
                values={{ count: screenshot.manualBindingsCount }}
              />
            </Text>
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
            <Tooltip whenTruncated>
              <TooltipTrigger
                render={
                  <Row
                    tagName="p"
                    spacing="1u"
                    pushToEnd
                    alignY="center"
                    textSize="xsmall"
                    textWeight="medium"
                    textTone="info"
                    width="auto"
                    minWidth="0"
                    role="status"
                  />
                }
              >
                <Spinner size="xs" />
                <Text tagName="span" lineClamp={1} size="inherit">
                  {matchStatusLabel}
                </Text>
              </TooltipTrigger>
              <TooltipContent>{matchStatusLabel}</TooltipContent>
            </Tooltip>
          ) : matchOutcome ? (
            <MatchOutcome outcome={matchOutcome} />
          ) : null}
        </CardRow>
        <CardRow kind="origin">
          <Box tagName="span" flexSize="fixed">
            {sourceLabel(screenshot.source, intl)}
          </Box>
          <Text tagName="span" size="inherit" aria-hidden="true">
            ·
          </Text>
          <Tooltip whenTruncated>
            <TooltipTrigger render={<Text tagName="span" lineClamp={1} size="inherit" />}>
              {added}
            </TooltipTrigger>
            <TooltipContent>{added}</TooltipContent>
          </Tooltip>
          {screenshot.branchName ? (
            <Tooltip whenTruncated>
              <TooltipTrigger render={<Badge variant="outline" />}>
                <GitBranchIcon data-icon="inline-start" />
                <Text tagName="span" maxWidth="6rem" lineClamp={1} size="inherit">
                  {screenshot.branchName}
                </Text>
              </TooltipTrigger>
              <TooltipContent>{screenshot.branchName}</TooltipContent>
            </Tooltip>
          ) : null}
        </CardRow>
      </Box>
    </li>
  );
}

/** What the last match found, until the next one. */
function MatchOutcome({ outcome }: { outcome: ProjectScreenshotMatchOutcome }) {
  const matched = outcome.status === "matched";
  return (
    <Row
      tagName="span"
      spacing="0.5u"
      pushToEnd
      alignY="center"
      textSize="xsmall"
      textWeight="medium"
      width="auto"
      minWidth="0"
    >
      {matched ? (
        <CheckCircleIcon weight="fill" className="size-4 shrink-0 text-success" aria-hidden />
      ) : (
        <WarningCircleIcon weight="fill" className="size-4 shrink-0 text-destructive" aria-hidden />
      )}
      <Text tagName="span" lineClamp={1} size="inherit">
        {matched ? (
          <FormattedMessage {...messages.cardMatched} values={{ count: outcome.count }} />
        ) : (
          <FormattedMessage {...messages.cardMatchFailed} />
        )}
      </Text>
    </Row>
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
  onSave: (name: string) => Promise<void>;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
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
            if (!trimmed) return;
            failure.clear();
            onSave(trimmed).catch((error: unknown) =>
              failure.show(intl.formatMessage(messages.renameFailed), error),
            );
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
          {failure.notice}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button type="submit" pending={isSaving} disabled={!trimmed}>
              <FormattedMessage {...messages.renameSave} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
