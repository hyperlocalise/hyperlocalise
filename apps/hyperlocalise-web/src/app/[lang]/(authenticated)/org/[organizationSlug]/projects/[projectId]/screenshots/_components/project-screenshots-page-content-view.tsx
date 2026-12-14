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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";
import type { ProjectScreenshotUploadRow } from "@/lib/visual-context/project-screenshot-uploads";
import {
  PROJECT_SCREENSHOT_SOURCES,
  type ProjectScreenshot,
  type ProjectScreenshotFilter,
  type ProjectScreenshotMatchStatus,
  type ProjectScreenshotSort,
  type ProjectScreenshotSource,
} from "@/lib/visual-context/project-screenshots.types";

import { ProjectPageShell, ProjectSectionHeader } from "../../_components/project-page-shell";
import {
  ProjectScreenshotsMatchDialog,
  type ProjectScreenshotKeyOption,
  type ProjectScreenshotMatchScope,
} from "./project-screenshots-match-dialog";
import { projectScreenshotsPageContentMessages as messages } from "./project-screenshots-page-content.messages";

const ACCEPTED_IMAGE_TYPES = "image/png,image/jpeg,image/webp";
const SKELETON_CARDS = 8;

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

export type ProjectScreenshotsPageContentViewProps = {
  /** How many strings have a screenshot; shown above the screenshots. */
  coverageCard?: ReactNode;
  /** Picks the version branch whose screenshots are listed; shown in the page header. */
  branchPicker?: ReactNode;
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
  isMatching: boolean;
  onDownload: (screenshotIds: string[]) => void;
  isDownloading: boolean;
  /** Resolves true once saved; the dialog stays open after a failure. */
  onRename: (screenshotId: string, name: string) => Promise<boolean>;
  isRenaming: boolean;
  onDelete: (screenshotIds: string[]) => Promise<void>;
  isDeleting: boolean;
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
    branchPicker,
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
    isMatching,
    onDownload,
    isDownloading,
    onRename,
    isRenaming,
    onDelete,
    isDeleting,
  } = props;
  const intl = useIntl();
  const [matchTarget, setMatchTarget] = useState<string[] | null>(null);
  const [isEditingUploadScope, setIsEditingUploadScope] = useState(false);
  const [renameTarget, setRenameTarget] = useState<ProjectScreenshot | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectScreenshot[] | null>(null);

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
  const selectedScreenshots = screenshots.filter((screenshot) => selectedIds.has(screenshot.id));

  if (isProviderProject) {
    return (
      <ProjectPageShell>
        <ProjectSectionHeader icon={ImagesIcon} section={intl.formatMessage(messages.title)} />
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.providerUnavailable} />
        </TypographyP>
      </ProjectPageShell>
    );
  }

  const showEmptyProject = !isLoading && !isError && total === 0 && !hasActiveFilters(query);

  return (
    <ProjectPageShell>
      <ProjectSectionHeader
        icon={ImagesIcon}
        section={intl.formatMessage(messages.title)}
        actions={branchPicker}
      />
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.description} />
      </TypographyP>
      {!canManage ? (
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.readOnlyNotice} />
        </TypographyP>
      ) : null}

      {coverageCard}

      {canManage ? (
        <UploadPanel
          uploads={uploads}
          onUploadFiles={onUploadFiles}
          onClearUploads={onClearUploads}
          matchAfterUpload={matchAfterUpload}
          onMatchAfterUploadChange={onMatchAfterUploadChange}
          matchAfterUploadScope={matchAfterUploadScope}
          onEditScope={() => setIsEditingUploadScope(true)}
        />
      ) : null}

      {showEmptyProject ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyMedia variant="icon">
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
        </Empty>
      ) : (
        <>
          <Toolbar query={query} onQueryChange={onQueryChange} files={files} />

          <div className="flex min-h-9 flex-wrap items-center gap-3 text-sm">
            {screenshots.length > 0 ? (
              <label className="flex items-center gap-2">
                <Checkbox
                  checked={allOnPageSelected}
                  indeterminate={selectedOnPage.length > 0 && !allOnPageSelected}
                  onCheckedChange={toggleAllOnPage}
                  aria-label={intl.formatMessage(messages.selectAll)}
                />
                <span className="text-muted-foreground">
                  {selectedIds.size > 0 ? (
                    <FormattedMessage {...messages.selected} values={{ count: selectedIds.size }} />
                  ) : (
                    <FormattedMessage {...messages.total} values={{ count: total }} />
                  )}
                </span>
              </label>
            ) : null}
            {selectedIds.size > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {canManage ? (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setMatchTarget([...selectedIds])}
                  >
                    <FormattedMessage {...messages.matchSelected} />
                  </Button>
                ) : null}
                <Button
                  size="sm"
                  variant="outline"
                  disabled={isDownloading}
                  onClick={() => onDownload([...selectedIds])}
                >
                  {isDownloading ? <Spinner /> : null}
                  <FormattedMessage {...messages.downloadSelected} />
                </Button>
                {canManage ? (
                  <Button
                    size="sm"
                    variant="destructive"
                    disabled={selectedScreenshots.length === 0}
                    onClick={() => setDeleteTarget(selectedScreenshots)}
                  >
                    <FormattedMessage {...messages.deleteSelected} />
                  </Button>
                ) : null}
                <Button size="sm" variant="ghost" onClick={() => onSelectedIdsChange(new Set())}>
                  <FormattedMessage {...messages.clearSelection} />
                </Button>
              </div>
            ) : null}
          </div>

          {isError ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <WarningCircleIcon />
                </EmptyMedia>
                <EmptyTitle>
                  <FormattedMessage {...messages.loadFailed} />
                </EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="outline" onClick={onRetry}>
                  <FormattedMessage {...messages.retry} />
                </Button>
              </EmptyContent>
            </Empty>
          ) : isLoading ? (
            <div
              className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4"
              aria-busy="true"
            >
              {Array.from({ length: SKELETON_CARDS }, (_, index) => (
                <Skeleton key={index} className="aspect-[4/3] w-full rounded-lg" />
              ))}
            </div>
          ) : screenshots.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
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
            <ul className="grid grid-cols-[repeat(auto-fill,minmax(14rem,1fr))] gap-4">
              {screenshots.map((screenshot) => (
                <ScreenshotCard
                  key={screenshot.id}
                  screenshot={screenshot}
                  canManage={canManage}
                  isSelected={selectedIds.has(screenshot.id)}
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
          onSearchKeys={onSearchKeys}
          onConfirm={(scope) => {
            void onMatch(matchTarget, scope).then(() => setMatchTarget(null));
          }}
          onOpenChange={(open) => {
            if (!open) setMatchTarget(null);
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
          if (!open) setDeleteTarget(null);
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
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...messages.cancel} />
            </AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              disabled={isDeleting}
              onClick={() => {
                const target = deleteTarget ?? [];
                void onDelete(target.map((screenshot) => screenshot.id)).then(() =>
                  setDeleteTarget(null),
                );
              }}
            >
              {isDeleting ? <Spinner /> : null}
              <FormattedMessage {...messages.deleteConfirm} />
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </ProjectPageShell>
  );
}

function UploadPanel({
  uploads,
  onUploadFiles,
  onClearUploads,
  matchAfterUpload,
  onMatchAfterUploadChange,
  matchAfterUploadScope,
  onEditScope,
}: {
  uploads: ProjectScreenshotUploadRow[];
  onUploadFiles: (files: File[]) => void;
  onClearUploads: () => void;
  matchAfterUpload: boolean;
  onMatchAfterUploadChange: (value: boolean) => void;
  matchAfterUploadScope: ProjectScreenshotMatchScope;
  onEditScope: () => void;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const done = uploads.filter((row) => row.status === "done").length;
  const failed = uploads.filter((row) => row.status === "failed").length;
  const isBusy = uploads.some((row) => row.status === "queued" || row.status === "uploading");

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const files = [...event.dataTransfer.files];
    if (files.length > 0) {
      onUploadFiles(files);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={onDrop}
        className={cn(
          "flex flex-col items-center gap-2 rounded-lg border border-dashed px-6 py-6 text-center transition-colors",
          isDragging ? "border-primary bg-primary-muted" : "border-border",
        )}
      >
        <UploadSimpleIcon className="size-6 text-muted-foreground" />
        <p className="text-sm font-medium">
          <FormattedMessage {...messages.dropTitle} />
        </p>
        <p className="text-xs text-muted-foreground">
          <FormattedMessage {...messages.dropHint} />
        </p>
        <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
          <FormattedMessage {...messages.uploadButton} />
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
            if (files.length > 0) {
              onUploadFiles(files);
            }
          }}
        />
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm">
        <label className="flex items-center gap-2">
          <Checkbox
            checked={matchAfterUpload}
            onCheckedChange={(checked) => onMatchAfterUploadChange(checked === true)}
          />
          <FormattedMessage {...messages.matchAfterUpload} />
        </label>
        {matchAfterUpload ? (
          <>
            <span className="text-muted-foreground">
              · <MatchScopeSummary scope={matchAfterUploadScope} />
            </span>
            <Button size="xs" variant="ghost" onClick={onEditScope}>
              <FormattedMessage {...messages.changeScope} />
            </Button>
          </>
        ) : null}
      </div>

      {uploads.length > 0 ? (
        <div className="rounded-lg border">
          <div className="flex items-center justify-between border-b px-3 py-2 text-sm">
            <span aria-live="polite">
              <FormattedMessage
                {...messages.uploadsTitle}
                values={{ done, total: uploads.length }}
              />
              {failed > 0 ? (
                <span className="text-destructive">
                  {" · "}
                  <FormattedMessage {...messages.uploadsFailedCount} values={{ failed }} />
                </span>
              ) : null}
            </span>
            {!isBusy ? (
              <Button size="xs" variant="ghost" onClick={onClearUploads}>
                <FormattedMessage {...messages.clearUploads} />
              </Button>
            ) : null}
          </div>
          <ul className="max-h-60 overflow-y-auto text-sm">
            {uploads.map((row) => (
              <li
                key={row.id}
                className="flex items-center justify-between gap-3 border-b px-3 py-1.5 last:border-b-0"
              >
                <span className="min-w-0 truncate">{row.name}</span>
                <span
                  className={cn(
                    "flex shrink-0 items-center gap-1 text-xs",
                    row.status === "failed" ? "text-destructive" : "text-muted-foreground",
                  )}
                >
                  {row.status === "uploading" ? <Spinner className="size-3" /> : null}
                  {row.status === "done" ? <CheckCircleIcon className="size-3.5" /> : null}
                  {row.status === "failed" ? <WarningCircleIcon className="size-3.5" /> : null}
                  {uploadStatusLabel(row, intl)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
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
      <Input
        type="search"
        value={query.search}
        onChange={(event) => onQueryChange({ search: event.target.value })}
        placeholder={intl.formatMessage(messages.searchPlaceholder)}
        aria-label={intl.formatMessage(messages.searchLabel)}
        className="w-full sm:w-72"
      />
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
      <SelectTrigger size="sm" aria-label={label} className={cn("w-auto min-w-36", className)}>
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
  const boundTotal = screenshot.manualBindingsCount + screenshot.autoBindingsCount;

  return (
    <li
      className={cn(
        "group relative flex flex-col overflow-hidden rounded-lg border bg-card",
        isSelected && "border-primary ring-1 ring-primary",
      )}
    >
      <div className="relative aspect-[4/3] bg-muted">
        {/* Signed object-storage URLs; next/image would proxy and cache them past expiry. */}
        <button
          type="button"
          className="block size-full cursor-zoom-in focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset disabled:cursor-default"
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
        <div className="absolute start-2 top-2 rounded bg-background/90 p-1">
          <Checkbox
            checked={isSelected}
            onCheckedChange={onToggleSelected}
            aria-label={intl.formatMessage(messages.selectScreenshot, { name })}
          />
        </div>
        <div className="absolute end-2 top-2">
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  size="icon-sm"
                  variant="secondary"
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
                  <DropdownMenuItem onClick={onMatch} disabled={matchStatus !== null}>
                    <FormattedMessage {...messages.matchOne} />
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem variant="destructive" onClick={onDelete}>
                    <FormattedMessage {...messages.deleteOne} />
                  </DropdownMenuItem>
                </>
              ) : null}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      <div className="flex flex-col gap-1.5 p-3">
        <p className="truncate text-sm font-medium" title={name}>
          {name}
        </p>
        <div className="flex flex-wrap items-center gap-1">
          {boundTotal === 0 ? (
            <Badge variant="outline">
              <FormattedMessage {...messages.noStrings} />
            </Badge>
          ) : null}
          {screenshot.manualBindingsCount > 0 ? (
            <Badge variant="secondary">
              <FormattedMessage
                {...messages.manualCount}
                values={{ count: screenshot.manualBindingsCount }}
              />
            </Badge>
          ) : null}
          {screenshot.autoBindingsCount > 0 ? (
            <Badge variant="warning">
              <FormattedMessage
                {...messages.autoCount}
                values={{ count: screenshot.autoBindingsCount }}
              />
            </Badge>
          ) : null}
          <Badge variant="outline">{sourceLabel(screenshot.source, intl)}</Badge>
          {screenshot.branchName ? (
            <Badge variant="outline" title={screenshot.branchName}>
              <GitBranchIcon data-icon="inline-start" />
              <span className="max-w-24 truncate">{screenshot.branchName}</span>
            </Badge>
          ) : null}
        </div>
        <p className="flex items-center gap-1 text-xs text-muted-foreground">
          {matchStatus ? <Spinner className="size-3" /> : null}
          {matchStatus === "queued" ? (
            <FormattedMessage {...messages.statusMatchQueued} />
          ) : matchStatus === "in_progress" ? (
            <FormattedMessage {...messages.statusMatching} />
          ) : (
            <FormattedMessage {...messages.statusReady} />
          )}
        </p>
        <p className="truncate text-xs text-muted-foreground">
          {screenshot.createdBy?.name ? (
            <FormattedMessage
              {...messages.addedBy}
              values={{ name: screenshot.createdBy.name, date }}
            />
          ) : (
            <FormattedMessage {...messages.addedAt} values={{ date }} />
          )}
        </p>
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
      <DialogContent className="sm:max-w-md">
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
