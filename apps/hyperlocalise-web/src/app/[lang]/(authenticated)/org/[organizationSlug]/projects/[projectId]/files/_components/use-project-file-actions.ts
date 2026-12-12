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
import { useMemo, useState } from "react";
import { useIntl, type IntlShape } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import {
  buildProjectFileContentEditorHref,
  canOpenProjectFileContentEditor,
} from "@/lib/projects/project-file-content-editor-routing";
import { sourcePathSupportsSrxSegmentation } from "@/lib/i18n/srx/format-supports";
import { sourcePathImportKind } from "@/lib/projects/files/source-file-import-settings-schema";
import { supportsTranslationAsSource } from "@/lib/projects/files/translation-as-source-support";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  resolvedProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { getProjectWorkspaceCapabilities } from "@/lib/projects/workspace-resource-capabilities";
import {
  inferSupportedFileTranslationFileFormat,
  isSupportedSourceUploadFormat,
} from "@/lib/translation/file-formats";

import { useProjectFileActionsMessages } from "./use-project-file-actions.messages";

const EMPTY_STRING_ARRAY: readonly string[] = [];

export type ProjectFileActionCapabilities = {
  canOpenCat: boolean;
  canTranslateWithAgent: boolean;
  contentEditorHref: ReturnType<typeof buildProjectFileContentEditorHref>;
  isNativeFile: boolean;
  canConfigureSegmentation: boolean;
  canConfigureImportSettings: boolean;
  canUseTranslationAsSource: boolean;
  translateDisabledTitle: string | undefined;
  /** Whether the menu shows Delete file at all: files stored in this workspace. */
  showDeleteFile: boolean;
  /** Whether Delete file can run; repository-synced files would come back on the next sync. */
  canDeleteFile: boolean;
  deleteDisabledTitle: string | undefined;
  /** Whether Rename or move can run; like Delete file, not for repository-synced files. */
  canMoveFile: boolean;
  moveDisabledTitle: string | undefined;
};

/** Upload surfaces of repository content sync; deleting those files here would not stick. */
const REPOSITORY_SYNC_UPLOAD_SURFACES: ReadonlySet<string> = new Set([
  "content_sync",
  "gitlab_content_sync",
]);

export function isRepositorySyncedProjectFile(file: ProjectFileRecord) {
  const uploadSurface = file.metadata.uploadSurface;
  return typeof uploadSurface === "string" && REPOSITORY_SYNC_UPLOAD_SURFACES.has(uploadSurface);
}

/**
 * Only Word, Excel, JSON and HTML files in projects that store their own files can send their
 * translation to another project as its source, and only from the default branch, which sends
 * read from. A file the repository sync brings in is not sent, since the repository owns its
 * source text; see the chained stages design record.
 */
export function canUseTranslationAsSource(
  projectId: string,
  file: ProjectFileRecord,
  branch: string | null = null,
) {
  return (
    !file.provider &&
    getProjectWorkspaceCapabilities({ projectId }).canUploadFiles &&
    resolvedProjectBranchName(branch) === DEFAULT_PROJECT_BRANCH_NAME &&
    !isRepositorySyncedProjectFile(file) &&
    supportsTranslationAsSource(file.sourcePath)
  );
}

export function buildProjectFileActionCapabilities({
  organizationSlug,
  projectId,
  file,
  highlightLocale,
  projectTargetLocales,
  branch = null,
  intl,
}: {
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord;
  highlightLocale: string | null;
  projectTargetLocales?: readonly string[] | null;
  branch?: string | null;
  intl: IntlShape;
}): ProjectFileActionCapabilities {
  const isNativeFile = !file.provider;
  const targetLocales = projectTargetLocales ?? EMPTY_STRING_ARRAY;
  const canOpenCat = canOpenProjectFileContentEditor(file);
  const canTranslateWithAgent =
    isNativeFile &&
    Boolean(file.storedFileId) &&
    (isSupportedSourceUploadFormat(file.sourcePath) ||
      Boolean(inferSupportedFileTranslationFileFormat(file.sourcePath))) &&
    targetLocales.length > 0;
  const contentEditorHref = buildProjectFileContentEditorHref(
    organizationSlug,
    projectId,
    file,
    highlightLocale,
    branch,
    projectTargetLocales,
  );
  const translateDisabledTitle = canTranslateWithAgent
    ? undefined
    : intl.formatMessage(useProjectFileActionsMessages.translateDisabledTitle);
  const showDeleteFile =
    isNativeFile && getProjectWorkspaceCapabilities({ projectId }).canUploadFiles;
  const isRepositorySynced = isRepositorySyncedProjectFile(file);

  return {
    canOpenCat,
    canTranslateWithAgent,
    canConfigureSegmentation: isNativeFile && sourcePathSupportsSrxSegmentation(file.sourcePath),
    canConfigureImportSettings: isNativeFile && sourcePathImportKind(file.sourcePath) !== null,
    canUseTranslationAsSource: canUseTranslationAsSource(projectId, file, branch),
    contentEditorHref,
    isNativeFile,
    translateDisabledTitle,
    showDeleteFile,
    canDeleteFile: showDeleteFile && !isRepositorySynced,
    deleteDisabledTitle:
      showDeleteFile && isRepositorySynced
        ? intl.formatMessage(useProjectFileActionsMessages.deleteSyncedFileTitle)
        : undefined,
    canMoveFile: showDeleteFile && !isRepositorySynced,
    moveDisabledTitle:
      showDeleteFile && isRepositorySynced
        ? intl.formatMessage(useProjectFileActionsMessages.moveSyncedFileTitle)
        : undefined,
  };
}

export function useProjectFileActions({
  organizationSlug,
  projectId,
  file,
  highlightLocale,
  projectTargetLocales,
  sourceLocale = "en",
  nativeSourcePaths = EMPTY_STRING_ARRAY,
  branch = null,
}: {
  organizationSlug: string;
  projectId: string;
  file: ProjectFileRecord;
  highlightLocale: string | null;
  projectTargetLocales?: readonly string[] | null;
  sourceLocale?: string;
  nativeSourcePaths?: readonly string[];
  branch?: string | null;
}) {
  const intl = useIntl();
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [downloadDialogOpen, setDownloadDialogOpen] = useState(false);
  const [translateDialogOpen, setTranslateDialogOpen] = useState(false);
  const [segmentationDialogOpen, setSegmentationDialogOpen] = useState(false);
  const [messageFormatDialogOpen, setMessageFormatDialogOpen] = useState(false);
  const [importSettingsDialogOpen, setImportSettingsDialogOpen] = useState(false);

  const {
    canOpenCat,
    canTranslateWithAgent,
    canConfigureSegmentation,
    canConfigureImportSettings,
    contentEditorHref,
    isNativeFile,
    translateDisabledTitle,
  } = buildProjectFileActionCapabilities({
    organizationSlug,
    projectId,
    file,
    highlightLocale,
    projectTargetLocales,
    branch,
    intl,
  });
  const targetLocales = projectTargetLocales ?? EMPTY_STRING_ARRAY;
  const stableTargetLocales = useMemo(() => [...targetLocales], [targetLocales]);

  return {
    branch,
    canOpenCat,
    canConfigureSegmentation,
    canConfigureImportSettings,
    canTranslateWithAgent,
    contentEditorHref,
    downloadDialogOpen,
    highlightLocale,
    importDialogOpen,
    importSettingsDialogOpen,
    isNativeFile,
    messageFormatDialogOpen,
    nativeSourcePaths,
    organizationSlug,
    projectId,
    segmentationDialogOpen,
    setDownloadDialogOpen,
    setImportDialogOpen,
    setImportSettingsDialogOpen,
    setMessageFormatDialogOpen,
    setSegmentationDialogOpen,
    setTranslateDialogOpen,
    sourceLocale,
    stableTargetLocales,
    targetLocales,
    translateDialogOpen,
    translateDisabledTitle,
  };
}
