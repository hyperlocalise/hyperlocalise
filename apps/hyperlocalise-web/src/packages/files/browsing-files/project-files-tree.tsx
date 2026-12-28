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
import { useEffect, useMemo, useRef, useState } from "react";
import type { ContextMenuOpenContext, FileTreeRowDecorationContext } from "@pierre/trees";
import { FileTree as PierreFileTree, useFileTree } from "@pierre/trees/react";
import "@pierre/trees/web-components";
import { useIntl, type IntlShape } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { wantsNativeMenu } from "@/components/ui/row-menu";
import { SearchField } from "@/components/ui/search-field";
import { NothingFound } from "@/components/ui/nothing-found";
import { cn } from "@/lib/primitives/cn";
import { isSourceFileIngestFailed } from "@/lib/projects/files/source-file-ingest-state";
import { formatRelativeTimestamp, formatTimestamp } from "@/lib/time-zone/format-timestamp";

import {
  buildProjectFileProgressLookup,
  findProjectFileProgress,
  projectFileKind,
  projectFileRowDecoration,
  projectFileWorkLeft,
  projectFolderRowDecoration,
  summarizeProjectFolders,
  type ProjectFileStatus,
} from "./arranging-rows/project-files-tree-decoration";
import type { BrowsedFile, FileProgress } from "./browsed-file";
import type { FileActions } from "./file-actions";
import { useTreeSearchMarks } from "./arranging-rows/use-tree-search-marks";
import { ProjectFileTreeContextMenu } from "./project-file-tree-context-menu";
import { JOB_STATUS_KINDS, type JobStatus } from "@/packages/jobs/tracking-jobs/job-status";
import { getJobStatusMessage } from "@/packages/jobs/tracking-jobs/job-status.messages";
import { projectFilesTreeMessages as messages } from "./project-files-tree.messages";
import { projectFilesTreeIcons } from "./arranging-rows/project-files-tree-icons";
import {
  arrangeProjectFiles,
  matchesProjectFileSearch,
} from "./arranging-rows/project-files-tree-rows";
import {
  TREE_CSS,
  TREE_ROW_HEIGHT_PX,
  TREE_STYLE,
  type ProjectFilesTreeLayout,
} from "./arranging-rows/project-files-tree-styles";
import { formatBytes } from "./file-size-label";
import { keepOneFilePerPath } from "./files-by-path";
import {
  describeTranslationAsSourceSends,
  type TranslationAsSourceReceipt,
  type TranslationAsSourceSend,
} from "./sent-files";
import { useProjectFilesTreeCollapsedFolders } from "./use-project-files-tree-collapsed-folders";

const TREE_HEIGHT: Record<ProjectFilesTreeLayout, string> = {
  lines: "480px",
  // As much of the window as the header of the page leaves.
  columns: "clamp(480px, calc(100dvh - 300px), 960px)",
};

/** The tree measures itself and draws what fits after its first rows. */
const MAX_FIRST_ROWS = 60;

const NO_FILE_PROGRESS: readonly FileProgress[] = [];

/** The other projects each file was sent to as their source, by path. */
export type ProjectFilesTreeFileSends = ReadonlyMap<string, readonly TranslationAsSourceSend[]>;

/** The files sent here from another project, by path. */
export type ProjectFilesTreeFileReceipts = ReadonlyMap<string, TranslationAsSourceReceipt>;

type ActiveFileContextMenu = {
  file: BrowsedFile;
  context: ContextMenuOpenContext;
  /** False while the menu fades away. */
  open: boolean;
};

/** The row under an event. The tree draws its rows in a shadow root. */
function treeRowOf(event: Event) {
  return event
    .composedPath()
    .find(
      (node): node is HTMLElement =>
        node instanceof HTMLElement && typeof node.dataset.itemPath === "string",
    );
}

function fileListMetadata(file: BrowsedFile, intl: IntlShape) {
  const uploadedAt = file.uploadedAt ? formatTimestamp(file.uploadedAt, intl) : null;
  if (file.provider && file.byteSize === null) {
    return [
      file.provider.format,
      file.provider.resourceType === "file"
        ? intl.formatMessage(messages.providerFile)
        : intl.formatMessage(messages.providerKey),
      uploadedAt,
    ]
      .filter(Boolean)
      .join(" · ");
  }

  return [formatBytes(file.byteSize, intl), uploadedAt].filter(Boolean).join(" · ");
}

type FileMarks = {
  fileReceipts?: ProjectFilesTreeFileReceipts;
  fileSends?: ProjectFilesTreeFileSends;
  intl: IntlShape;
};

/** Where a file was sent as a source, or came from. */
function projectFileSends(
  file: BrowsedFile,
  { jobStatus, metadata }: { jobStatus: JobStatus | null; metadata: string },
  { fileReceipts, fileSends, intl }: FileMarks,
) {
  const sends = fileSends?.get(file.sourcePath) ?? [];
  const receipt = fileReceipts?.get(file.sourcePath);
  return sends.length > 0 || receipt
    ? describeTranslationAsSourceSends(sends, { jobStatus, metadata }, intl, receipt)
    : null;
}

/** These say more about a file than how many strings are left. */
const isJobWorthSaying = (status: JobStatus) =>
  ["queued", "running", "failed"].includes(JOB_STATUS_KINDS[status]);

/** What a file's row says about its work: the first of these that there is something to say about. */
function projectFileStatus(
  file: BrowsedFile,
  {
    doneLabelAt,
    fileReceipts,
    fileSends,
    hideUploadedStatus,
    intl,
    layout,
    progressLookup,
  }: FileMarks & {
    doneLabelAt?: (sourcePath: string) => string | null;
    hideUploadedStatus: boolean;
    layout: ProjectFilesTreeLayout;
    progressLookup: ReturnType<typeof buildProjectFileProgressLookup>;
  },
): ProjectFileStatus | null {
  const doneLabel = doneLabelAt?.(file.sourcePath);
  if (doneLabel) {
    return { mark: "done", text: doneLabel };
  }

  const metadata = fileListMetadata(file, intl);
  if (!file.provider && isSourceFileIngestFailed(file.ingestState)) {
    const error = file.ingestError?.trim();
    return {
      mark: "failed",
      text: intl.formatMessage(messages.extractionFailed),
      detail: error ? intl.formatMessage(messages.extractionFailedTitle, { error }) : metadata,
    };
  }

  const jobStatus = file.latestJob?.status;
  const job = jobStatus
    ? {
        mark: JOB_STATUS_KINDS[jobStatus],
        text: intl.formatMessage(getJobStatusMessage(jobStatus)),
        detail: metadata,
      }
    : null;
  const isJobFirst =
    !hideUploadedStatus && !file.isHidden && jobStatus && isJobWorthSaying(jobStatus);
  const workLeft = isJobFirst
    ? null
    : projectFileWorkLeft(file, findProjectFileProgress(progressLookup, file), intl);
  // With columns this is a note beside the name.
  const sends =
    layout === "lines"
      ? projectFileSends(
          file,
          { jobStatus: workLeft ? null : (jobStatus ?? null), metadata },
          { fileReceipts, fileSends, intl },
        )
      : null;
  if (workLeft) {
    return sends
      ? {
          mark: sends.mark ?? workLeft.mark,
          text: `${workLeft.text} \u00b7 ${sends.text}`,
          detail: [workLeft.detail, sends.detail].filter(Boolean).join("\n"),
        }
      : workLeft;
  }
  if (file.provider && !isJobFirst) {
    return null;
  }
  if (sends ?? job) {
    return sends ?? job;
  }
  return hideUploadedStatus
    ? null
    : { text: intl.formatMessage(messages.uploaded), detail: metadata };
}

/** The files of a project in their folders, and what is left to do in each. */
export function ProjectFilesTree<File extends BrowsedFile>({
  files,
  selectedSourcePath,
  selectionRevision,
  onSelectFile,
  onActivateFile,
  fileActions,
  ariaLabel,
  fillHeight = false,
  fileProgress = NO_FILE_PROGRESS,
  searchQuery,
  onClearSearch,
  collapsedFoldersStorageKey,
  fileSends,
  fileReceipts,
  hideUploadedStatus = false,
  doneLabelAt,
  layout = "lines",
}: {
  files: File[];
  selectedSourcePath: string | null;
  /**
   * Changing it selects `selectedSourcePath` again. A caller that keeps the open file after a
   * click on another (the person chose to stay) bumps it, so the clicked row does not stay
   * selected and a second click on it is a selection change again.
   */
  selectionRevision?: number;
  onSelectFile: (sourcePath: string) => void;
  onActivateFile?: (sourcePath: string) => void;
  fileActions?: FileActions<File>;
  ariaLabel?: string;
  /** For translators: the strings left before the state of a job, and no "Uploaded". */
  hideUploadedStatus?: boolean;
  /** Persists collapsed folders in localStorage under this key. */
  collapsedFoldersStorageKey?: string;
  /** Marks files sent to another project as its source, after their latest job status. */
  fileSends?: ProjectFilesTreeFileSends;
  /** Marks files sent here from another project. */
  fileReceipts?: ProjectFilesTreeFileReceipts;
  /** Stretch to the parent height instead of its own height. */
  fillHeight?: boolean;
  /** Per-file progress for the active locale, shown as the strings left or to review. */
  fileProgress?: readonly FileProgress[];
  /** What was just done to a file, shown on its row: `labelAt` of `useDoneMark`. */
  doneLabelAt?: (sourcePath: string) => string | null;
  /** Filters rows from a field of the caller. Leave it out to get one above the list. */
  searchQuery?: string;
  /** Empties the caller's search field, offered when nothing matches. */
  onClearSearch?: () => void;
  /** Read once: give the tree another `key` to change it. `ProjectFilesTable` does. */
  layout?: ProjectFilesTreeLayout;
}) {
  const hasExternalSearch = searchQuery !== undefined;
  const intl = useIntl();
  const resolvedAriaLabel = ariaLabel ?? intl.formatMessage(messages.ariaLabel);
  const containerRef = useRef<HTMLDivElement>(null);
  const [ownSearchQuery, setOwnSearchQuery] = useState("");
  const query = (searchQuery ?? ownSearchQuery).trim();
  const displayFiles = useMemo(() => keepOneFilePerPath(files), [files]);
  const rows = useMemo(
    () =>
      arrangeProjectFiles(
        query
          ? displayFiles.filter((file) => matchesProjectFileSearch(file.sourcePath, query))
          : displayFiles,
      ),
    [displayFiles, query],
  );
  const treePathBySource = useMemo(
    () => new Map([...rows].map(([treePath, { file }]) => [file.sourcePath, treePath])),
    [rows],
  );
  const paths = useMemo(() => [...rows.keys()], [rows]);
  const pathsKey = useMemo(() => paths.join("\0"), [paths]);
  const fileByPath = useMemo(
    () => new Map(displayFiles.map((file) => [file.sourcePath, file])),
    [displayFiles],
  );
  const progressLookup = useMemo(
    () => buildProjectFileProgressLookup(fileProgress),
    [fileProgress],
  );
  const folderSummaries = useMemo(
    () => summarizeProjectFolders(rows.values(), progressLookup),
    [rows, progressLookup],
  );
  const icons = useMemo(
    () => projectFilesTreeIcons([...rows].map(([path, { file }]) => [path, projectFileKind(file)])),
    [rows],
  );
  const selectedTreePath = selectedSourcePath
    ? (treePathBySource.get(selectedSourcePath) ?? null)
    : null;
  const isSearchingRef = useRef(false);
  const latestStateRef = useRef({
    fileActions,
    rows,
    folderSummaries,
    fileSends,
    fileReceipts,
    intl,
    onSelectFile,
    onActivateFile,
    progressLookup,
    hideUploadedStatus,
    doneLabelAt,
  });
  const [activeFileContextMenu, setActiveFileContextMenu] = useState<ActiveFileContextMenu | null>(
    null,
  );
  const contextMenuHandlersRef = useRef({
    onOpen: (_itemPath: string, _context: ContextMenuOpenContext) => {},
    onClose: () => {},
  });

  useEffect(() => {
    latestStateRef.current = {
      fileActions,
      rows,
      folderSummaries,
      fileSends,
      fileReceipts,
      intl,
      onActivateFile,
      onSelectFile,
      progressLookup,
      hideUploadedStatus,
      doneLabelAt,
    };
  }, [
    fileActions,
    rows,
    folderSummaries,
    fileSends,
    fileReceipts,
    intl,
    onActivateFile,
    onSelectFile,
    progressLookup,
    hideUploadedStatus,
    doneLabelAt,
  ]);

  contextMenuHandlersRef.current = {
    onOpen: (itemPath, context) => {
      if (!latestStateRef.current.fileActions) {
        context.close({ restoreFocus: false });
        return;
      }

      const file = latestStateRef.current.rows.get(itemPath)?.file;
      if (!file) {
        context.close({ restoreFocus: false });
        return;
      }

      setActiveFileContextMenu({ file, context, open: true });
    },
    onClose: () => {
      setActiveFileContextMenu((menu) => menu && { ...menu, open: false });
    },
  };

  useEffect(() => {
    if (!activeFileContextMenu?.open) {
      return;
    }

    if (!fileActions || !fileByPath.has(activeFileContextMenu.file.sourcePath)) {
      activeFileContextMenu.context.close({ restoreFocus: false });
    }
  }, [activeFileContextMenu, fileActions, fileByPath]);

  useEffect(() => {
    if (!onActivateFile) {
      return;
    }

    const container = containerRef.current;
    if (!container) {
      return;
    }

    const handleDoubleClick = (event: MouseEvent) => {
      const path = treeRowOf(event)?.dataset.itemPath;
      const file = path ? latestStateRef.current.rows.get(path)?.file : undefined;
      if (file) {
        latestStateRef.current.onActivateFile?.(file.sourcePath);
      }
    };

    container.addEventListener("dblclick", handleDoubleClick);
    return () => container.removeEventListener("dblclick", handleDoubleClick);
  }, [onActivateFile]);

  /**
   * Own context-menu onOpen/onClose on the model baseline instead of
   * `renderContextMenu`. Pierre's React wrapper rewrites renderContextMenu
   * callbacks onto a composition object that is discarded whenever the host
   * effect re-runs (for example after preload identity churn). Baseline
   * callbacks survive that reset, so the "..." menu keeps rendering.
   */
  const { model } = useFileTree({
    id: "project-files-tree",
    flattenEmptyDirectories: true,
    initialExpansion: "open",
    initialSelectedPaths: selectedTreePath ? [selectedTreePath] : [],
    initialVisibleRowCount: Math.min(Math.max(paths.length, 8), MAX_FIRST_ROWS),
    itemHeight: TREE_ROW_HEIGHT_PX[layout],
    icons,
    paths,
    unsafeCSS: TREE_CSS[layout],
    getRowAttributes: ({ kind, path }) => {
      const file = kind === "file" ? latestStateRef.current.rows.get(path)?.file : undefined;
      return {
        // The path of a file's row leaves out folders with a single file.
        "data-source-path": file?.sourcePath ?? path,
        ...(file?.isHidden ? { "data-file-hidden": "" } : {}),
      };
    },
    composition: fileActions
      ? {
          contextMenu: {
            enabled: true,
            triggerMode: "both",
            buttonVisibility: "when-needed",
            onOpen: (item, context) => {
              if (item.kind !== "file") {
                context.close({ restoreFocus: false });
                return;
              }
              contextMenuHandlersRef.current.onOpen(item.path, context);
            },
            onClose: () => {
              contextMenuHandlersRef.current.onClose();
            },
          },
        }
      : undefined,
    renderRowDecoration: ({ item, row }: FileTreeRowDecorationContext) => {
      const state = latestStateRef.current;
      if (item.kind !== "file") {
        return projectFolderRowDecoration(
          (row.flattenedSegments ?? [row]).map((segment) => segment.name),
          state.folderSummaries.get(item.path),
          state.intl,
          layout,
        );
      }
      const fileRow = state.rows.get(item.path);
      if (!fileRow) {
        return null;
      }
      const { file } = fileRow;
      return projectFileRowDecoration(
        fileRow,
        projectFileStatus(file, { ...state, layout }),
        state.intl,
        layout === "columns"
          ? {
              note: projectFileSends(file, { jobStatus: null, metadata: "" }, state),
              progress: findProjectFileProgress(state.progressLookup, file),
              updated: file.uploadedAt ? formatRelativeTimestamp(file.uploadedAt, state.intl) : "",
            }
          : undefined,
      );
    },
    onSelectionChange: (nextSelectedPaths) => {
      const [nextPath] = nextSelectedPaths;
      if (!nextPath) {
        return;
      }

      const file = latestStateRef.current.rows.get(nextPath)?.file;
      if (file) {
        latestStateRef.current.onSelectFile(file.sourcePath);
      }
    },
  });

  useTreeSearchMarks(containerRef, query);

  const isSearchEmpty = query !== "" && rows.size === 0;

  const { preserveCollapsedFolders } = useProjectFilesTreeCollapsedFolders(
    model,
    collapsedFoldersStorageKey,
    () => isSearchingRef.current,
  );

  // Keyed on the path set, not array identity: each reset rebuilds the tree fully expanded.
  useEffect(() => {
    isSearchingRef.current = query !== "";
    preserveCollapsedFolders(() => model.resetPaths(pathsKey ? pathsKey.split("\0") : []));
  }, [model, pathsKey, preserveCollapsedFolders, query]);

  // Pierre has no decoration refresh API; re-setting icons re-renders every row.
  useEffect(() => {
    model.setIcons(icons);
  }, [model, icons, progressLookup, intl, fileSends, fileReceipts, doneLabelAt]);

  useEffect(() => {
    // No single file is open (All files): clear the rows, or a row clicked before the caller kept
    // the current view stays selected, and clicking it again reports nothing.
    if (!selectedSourcePath) {
      for (const path of model.getSelectedPaths()) {
        model.getItem(path)?.deselect();
      }
      return;
    }
    if (!selectedTreePath) {
      return;
    }

    // `select()` adds to the selection. Clear the other rows first, or a row clicked before the
    // caller kept the open file stays selected and is reported first again.
    for (const path of model.getSelectedPaths()) {
      if (path !== selectedTreePath) {
        model.getItem(path)?.deselect();
      }
    }
    model.getItem(selectedTreePath)?.select();
    model.scrollToPath(selectedTreePath, { offset: "nearest" });
  }, [pathsKey, model, selectedSourcePath, selectedTreePath, selectionRevision]);

  if (displayFiles.length === 0) {
    return null;
  }

  const activeMenuFile = activeFileContextMenu
    ? (fileByPath.get(activeFileContextMenu.file.sourcePath) ?? null)
    : null;

  return (
    <div
      ref={containerRef}
      onContextMenuCapture={(event) => {
        // The tree takes every right-click, also on a folder, which has no menu.
        const path = treeRowOf(event.nativeEvent)?.dataset.itemPath;
        if (!path || !rows.has(path) || wantsNativeMenu(event)) event.stopPropagation();
      }}
      className={cn("flex w-full min-w-0 flex-col gap-2", fillHeight && "h-full min-h-0")}
      style={fillHeight ? undefined : { height: TREE_HEIGHT[layout] }}
    >
      {hasExternalSearch ? null : (
        <SearchField
          size="sm"
          value={ownSearchQuery}
          onValueChange={setOwnSearchQuery}
          label={intl.formatMessage(messages.searchFiles)}
          placeholder={intl.formatMessage(messages.searchFiles)}
        />
      )}
      {isSearchEmpty ? (
        <NothingFound
          things="files"
          size="compact"
          query={query}
          onClearSearch={hasExternalSearch ? onClearSearch : () => setOwnSearchQuery("")}
        />
      ) : null}
      <Box minHeight="0" width="full" flexSize="grow" hidden={isSearchEmpty}>
        <PierreFileTree
          aria-label={resolvedAriaLabel}
          className="w-full min-w-0 border-0 bg-transparent"
          id="project-files-tree"
          model={model}
          style={TREE_STYLE}
        />
      </Box>
      {activeFileContextMenu && activeMenuFile && fileActions ? (
        <ProjectFileTreeContextMenu
          file={activeMenuFile}
          context={activeFileContextMenu.context}
          open={activeFileContextMenu.open}
          onClosed={() => setActiveFileContextMenu(null)}
          fileActions={fileActions}
        />
      ) : null}
    </div>
  );
}
