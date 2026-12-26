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
import { useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";

import { useProjectDeliveryRequirement } from "../../_components/use-project-delivery-requirement";
import { CreateTranslationJobDialog } from "./create-translation-job-dialog";
import { DownloadTranslationsDialog } from "./download-translations-dialog";
import { ImportTranslationsDialog } from "./import-translations-dialog";
import { ProjectFileImportSettingsDialog } from "./project-file-import-settings-dialog";
import { ProjectFileMessageFormatDialog } from "./project-file-message-format-dialog";
import { ProjectFileSegmentationDialog } from "./project-file-segmentation-dialog";
import type { useProjectFileActions } from "./use-project-file-actions";

export function ProjectFileActionDialogs({
  file,
  actions,
  canApproveImports = true,
  onDone,
}: {
  file: ProjectFileRecord;
  actions: ReturnType<typeof useProjectFileActions>;
  canApproveImports?: boolean;
  /** Says what a dialog did, for the row of the file. */
  onDone?: (label: string) => void;
}) {
  const intl = useIntl();
  const saved = () => onDone?.(intl.formatMessage(doneMarkMessages.saved));
  const deliveryRequirement = useProjectDeliveryRequirement({
    organizationSlug: actions.organizationSlug,
    projectId: actions.projectId,
    enabled: actions.isNativeFile && actions.downloadDialogOpen,
  });
  if (!actions.isNativeFile) {
    return null;
  }

  return (
    <>
      <CreateTranslationJobDialog
        open={actions.translateDialogOpen}
        onOpenChange={actions.setTranslateDialogOpen}
        organizationSlug={actions.organizationSlug}
        projectId={actions.projectId}
        file={file}
        sourceLocale={actions.sourceLocale}
        targetLocales={actions.stableTargetLocales}
        branch={actions.branch}
        onCreated={onDone}
      />
      <ImportTranslationsDialog
        open={actions.importDialogOpen}
        onOpenChange={actions.setImportDialogOpen}
        organizationSlug={actions.organizationSlug}
        projectId={actions.projectId}
        sourcePaths={
          actions.nativeSourcePaths.includes(file.sourcePath)
            ? actions.nativeSourcePaths
            : [file.sourcePath, ...actions.nativeSourcePaths]
        }
        initialSourcePath={file.sourcePath}
        targetLocales={actions.targetLocales}
        branch={actions.branch}
        canApprove={canApproveImports}
      />
      <DownloadTranslationsDialog
        open={actions.downloadDialogOpen}
        onOpenChange={actions.setDownloadDialogOpen}
        organizationSlug={actions.organizationSlug}
        projectId={actions.projectId}
        sourcePaths={actions.nativeSourcePaths}
        initialSourcePath={file.sourcePath}
        sourceLocale={actions.sourceLocale}
        targetLocales={actions.targetLocales}
        branch={actions.branch}
        deliveryRequirement={deliveryRequirement}
        onDownloaded={onDone}
      />
      {actions.segmentationDialogOpen ? (
        <ProjectFileSegmentationDialog
          open={actions.segmentationDialogOpen}
          onOpenChange={actions.setSegmentationDialogOpen}
          organizationSlug={actions.organizationSlug}
          projectId={actions.projectId}
          sourcePath={file.sourcePath}
          branch={actions.branch}
          onSaved={saved}
        />
      ) : null}
      {actions.messageFormatDialogOpen ? (
        <ProjectFileMessageFormatDialog
          open={actions.messageFormatDialogOpen}
          onOpenChange={actions.setMessageFormatDialogOpen}
          organizationSlug={actions.organizationSlug}
          projectId={actions.projectId}
          sourcePath={file.sourcePath}
          branch={actions.branch}
          onSaved={saved}
        />
      ) : null}
      {actions.importSettingsDialogOpen ? (
        <ProjectFileImportSettingsDialog
          open={actions.importSettingsDialogOpen}
          onOpenChange={actions.setImportSettingsDialogOpen}
          organizationSlug={actions.organizationSlug}
          projectId={actions.projectId}
          sourcePath={file.sourcePath}
          branch={actions.branch}
          onSaved={saved}
        />
      ) : null}
    </>
  );
}
