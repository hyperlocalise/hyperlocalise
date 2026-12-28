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
import { useHotkeys } from "@/hooks/use-hotkeys";

import { ContentEditorActivityLogDialog } from "@/components/content-editor/activity-log/content-editor-activity-log-dialog";
import { getCatShortcutHotkey } from "@/packages/content-editor/using-shortcuts/keyboard-shortcuts";
import { useOptionalCatWorkspace } from "@/components/content-editor/workspace/content-editor-workspace-context";
import type { CatBilingualImportHandler } from "@/packages/content-editor/importing-and-exporting/bilingual-import";
import type { ContentEditorFilteredExportFormat } from "@/lib/projects/content-editor/content-editor-filtered-export";

import { ContentEditorExportDialog } from "@/packages/content-editor/importing-and-exporting/export-dialog";
import type { ContentEditorFindReplaceHandlers } from "@/packages/content-editor/replacing-text/find-replace";
import { ContentEditorFindReplaceDialog } from "@/packages/content-editor/replacing-text/find-replace-dialog";
import { ContentEditorImportDialog } from "@/packages/content-editor/importing-and-exporting/import-dialog";

import { ContentEditorMoreMenu } from "@/packages/content-editor/using-toolbar/more-menu";

/** The More actions menu of the open file, with the dialogs it opens. */
export const ContentEditorOverflowMenu = observer(function ContentEditorOverflowMenu({
  filterLabel,
  onDownloadFilteredView,
  isDownloadingFilteredView = false,
  onCopyTranslation,
  isCopyingTranslation = false,
  onImportBilingualFile,
  isImportingBilingualFile = false,
  findReplace,
}: {
  filterLabel: string;
  onDownloadFilteredView?: (format: ContentEditorFilteredExportFormat) => void;
  isDownloadingFilteredView?: boolean;
  /** Copies the whole translation. Takes how many edits on screen aren't saved. */
  onCopyTranslation?: (unsavedCount: number) => void;
  isCopyingTranslation?: boolean;
  onImportBilingualFile?: CatBilingualImportHandler;
  isImportingBilingualFile?: boolean;
  /** Find and replace over the queue; omitted where the queue does not offer it. */
  findReplace?: ContentEditorFindReplaceHandlers;
}) {
  const store = useOptionalCatWorkspace();

  useHotkeys(getCatShortcutHotkey("findReplace"), () => store?.ui.openChromeDialog("findReplace"), {
    enabled: Boolean(store && findReplace),
    enableOnFormTags: true,
    enableOnContentEditable: true,
    preventDefault: true,
  });

  if (!store) {
    return null;
  }

  const { page, ui } = store;
  const activityScope =
    page.showActivityLog && page.organizationSlug && page.projectId && page.activitySourcePath
      ? {
          organizationSlug: page.organizationSlug,
          projectId: page.projectId,
          sourcePath: page.activitySourcePath,
        }
      : null;
  const closeDialog = (open: boolean) => {
    if (!open) {
      ui.closeChromeDialog();
    }
  };

  return (
    <>
      <ContentEditorMoreMenu
        onFindReplace={findReplace ? () => ui.openChromeDialog("findReplace") : undefined}
        onExport={onDownloadFilteredView ? () => ui.openChromeDialog("export") : undefined}
        isExporting={isDownloadingFilteredView}
        onCopyTranslation={
          onCopyTranslation
            ? () => onCopyTranslation(store.segments.dirtySegmentIds.size)
            : undefined
        }
        isCopyingTranslation={isCopyingTranslation}
        onImport={onImportBilingualFile ? () => ui.openChromeDialog("import") : undefined}
        isImporting={isImportingBilingualFile}
        onShowActivity={activityScope ? () => ui.openChromeDialog("activity") : undefined}
      />

      {onDownloadFilteredView ? (
        <ContentEditorExportDialog
          open={ui.chromeDialog === "export"}
          onOpenChange={closeDialog}
          filterLabel={filterLabel}
          format={ui.exportFormat}
          onFormatChange={(format) => ui.setExportFormat(format)}
          isDownloading={isDownloadingFilteredView}
          onDownload={onDownloadFilteredView}
        />
      ) : null}
      {onImportBilingualFile ? (
        <ContentEditorImportDialog
          open={ui.chromeDialog === "import"}
          onOpenChange={closeDialog}
          locale={page.targetLocale || store.fileContext.targetLocale}
          isImporting={isImportingBilingualFile}
          canApprove={store.fileContext.canApproveTranslations !== false}
          onImport={onImportBilingualFile}
        />
      ) : null}
      {findReplace ? (
        <ContentEditorFindReplaceDialog
          open={ui.chromeDialog === "findReplace"}
          onOpenChange={closeDialog}
          locale={page.targetLocale || store.fileContext.targetLocale}
          handlers={findReplace}
        />
      ) : null}
      {activityScope ? (
        <ContentEditorActivityLogDialog
          open={ui.chromeDialog === "activity"}
          onOpenChange={closeDialog}
          {...activityScope}
        />
      ) : null}
    </>
  );
});
