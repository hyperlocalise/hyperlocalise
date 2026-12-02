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
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FileIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormattedMessage, useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { readApiResponseError } from "@/lib/api-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { getProjectWorkspaceCapabilities } from "@/lib/projects/workspace-resource-capabilities";
import {
  buildProjectFileContentEditorHref,
  canOpenProjectFileContentEditor,
  resolveProjectFileContentEditorTargetLocaleResolution,
} from "@/lib/projects/project-file-content-editor-routing";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import { getSupportedSourceUploadAccept } from "@/lib/translation/file-formats";

import {
  ProjectPageShell,
  ProjectSectionHeader,
  ProjectSectionTitle,
  useProjectPageQuery,
} from "../../_components/project-page-shell";
import { ProjectFileActionDialogs } from "./project-file-action-dialogs";
import { ProjectFileDeleteDialog } from "./project-file-delete-dialog";
import type { ProjectFileTreeActionsConfig } from "./project-file-tree-context-menu";
import { ProjectFilesBranchFilter } from "./project-files-branch-filter";
import {
  ProjectFilesTreePanel,
  projectFilesQueryKey,
  sortFilesByPath,
} from "./project-files-tree-panel";
import { ProjectFilesTree } from "./project-files-tree";
import { formatBytes } from "./project-files-shared";
import { projectFilesPageContentMessages as messages } from "./project-files-page-content.messages";
import { useProjectFileActions } from "./use-project-file-actions";
import {
  translationAsSourceReceiptsQueryKey,
  translationAsSourceSendsQueryKey,
} from "./translation-as-source-sent-mark";
import { UseTranslationAsSourceDialog } from "./use-translation-as-source-dialog";
import {
  PROJECT_FILES_MAX_UPLOAD,
  fileKey,
  sourcePathForFile,
  type ProjectFileDialogAction,
} from "../store/project-files-page-store";
import {
  ProjectFilesPageStoreProvider,
  useProjectFilesPageStore,
} from "../store/project-files-store-context";

const FILE_ACCEPT = getSupportedSourceUploadAccept();
const MAX_UPLOAD_FILES = PROJECT_FILES_MAX_UPLOAD;

function ProjectFileDialogHost({
  file,
  initialAction,
  organizationSlug,
  projectId,
  highlightLocale,
  projectTargetLocales,
  sourceLocale,
  nativeSourcePaths,
  branch,
  onClose,
}: {
  file: ProjectFileRecord;
  initialAction: ProjectFileDialogAction;
  organizationSlug: string;
  projectId: string;
  highlightLocale: string | null;
  projectTargetLocales?: readonly string[] | null;
  sourceLocale: string;
  nativeSourcePaths: readonly string[];
  branch: string | null;
  onClose: () => void;
}) {
  const actions = useProjectFileActions({
    organizationSlug,
    projectId,
    file,
    highlightLocale,
    projectTargetLocales,
    sourceLocale,
    nativeSourcePaths,
    branch,
  });
  const {
    downloadDialogOpen,
    importDialogOpen,
    importSettingsDialogOpen,
    messageFormatDialogOpen,
    segmentationDialogOpen,
    setDownloadDialogOpen,
    setImportDialogOpen,
    setImportSettingsDialogOpen,
    setMessageFormatDialogOpen,
    setSegmentationDialogOpen,
    setTranslateDialogOpen,
    translateDialogOpen,
  } = actions;
  const [hasOpened, setHasOpened] = useState(false);

  useEffect(() => {
    if (hasOpened) {
      return;
    }
    const openDialog = {
      translate: () => setTranslateDialogOpen(true),
      import: () => setImportDialogOpen(true),
      download: () => setDownloadDialogOpen(true),
      segmentation: () => setSegmentationDialogOpen(true),
      messageFormat: () => setMessageFormatDialogOpen(true),
      importSettings: () => setImportSettingsDialogOpen(true),
    }[initialAction];
    openDialog();
    setHasOpened(true);
  }, [
    hasOpened,
    initialAction,
    setDownloadDialogOpen,
    setImportDialogOpen,
    setImportSettingsDialogOpen,
    setMessageFormatDialogOpen,
    setSegmentationDialogOpen,
    setTranslateDialogOpen,
  ]);

  useEffect(() => {
    if (!hasOpened) {
      return;
    }

    const anyOpen =
      translateDialogOpen ||
      importDialogOpen ||
      downloadDialogOpen ||
      segmentationDialogOpen ||
      messageFormatDialogOpen ||
      importSettingsDialogOpen;
    if (!anyOpen) {
      onClose();
    }
  }, [
    downloadDialogOpen,
    hasOpened,
    importDialogOpen,
    importSettingsDialogOpen,
    messageFormatDialogOpen,
    onClose,
    segmentationDialogOpen,
    translateDialogOpen,
  ]);

  return <ProjectFileActionDialogs file={file} actions={actions} />;
}

function apiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files`;
}

export type ProjectFilesTreeRenderer = (props: {
  files: ProjectFileRecord[];
  selectedSourcePath: string | null;
  onSelectFile: (sourcePath: string | null) => void;
}) => ReactNode;

export type ProjectFilesErrorRenderer = (props: {
  organizationSlug: string;
  error: unknown;
}) => ReactNode;

function defaultRenderFilesTree({
  files,
  selectedSourcePath,
  onSelectFile,
}: Parameters<ProjectFilesTreeRenderer>[0]) {
  return (
    <ProjectFilesTree
      files={files}
      selectedSourcePath={selectedSourcePath}
      onSelectFile={onSelectFile}
    />
  );
}

function DefaultRenderFilesError({
  organizationSlug,
  error,
}: Parameters<ProjectFilesErrorRenderer>[0]) {
  const intl = useIntl();

  if (isTmsUserConnectionRequiredError(error)) {
    return (
      <TmsUserConnectionErrorPanel
        organizationSlug={organizationSlug}
        resource="files"
        error={error}
      />
    );
  }

  return (
    <>
      <TypographyP className="text-flame-100" size="small" weight="medium">
        <FormattedMessage {...messages.filesFailedToLoad} />
      </TypographyP>
      <TypographyP className="mt-1" size="small" tone="subtle">
        {error instanceof Error ? error.message : intl.formatMessage(messages.loadFailedFallback)}
      </TypographyP>
    </>
  );
}

function defaultRenderFilesError(props: Parameters<ProjectFilesErrorRenderer>[0]) {
  return <DefaultRenderFilesError {...props} />;
}

export function ProjectFilesPageContent({
  organizationSlug,
  projectId,
}: {
  organizationSlug: string;
  projectId: string;
}) {
  return (
    <ProjectFilesPageStoreProvider organizationSlug={organizationSlug} projectId={projectId}>
      <ProjectFilesPageContentInner />
    </ProjectFilesPageStoreProvider>
  );
}

const ProjectFilesPageContentInner = observer(function ProjectFilesPageContentInner() {
  const intl = useIntl();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const pageStore = useProjectFilesPageStore();
  const organizationSlug = pageStore.organizationSlug;
  const projectId = pageStore.projectId;
  const selectedFiles = pageStore.selectedFiles;
  const loadedFiles = pageStore.loadedFiles;

  const selectedSourcePath = searchParams.get("sourcePath");
  const highlightLocale = searchParams.get("locale");
  const selectedBranchParam = searchParams.get("branch");
  const projectCapabilities = getProjectWorkspaceCapabilities({ projectId: pageStore.projectId });
  const isProviderProject = projectCapabilities.isProviderProject;
  const selectedBranch = isProviderProject
    ? selectedBranchParam
    : selectedBranchParam || DEFAULT_PROJECT_BRANCH_NAME;

  const setSelectedSourcePath = useCallback(
    (sourcePath: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (sourcePath) {
        params.set("sourcePath", sourcePath);
      } else {
        params.delete("sourcePath");
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const setSelectedBranch = useCallback(
    (branch: string | null) => {
      const params = new URLSearchParams(searchParams.toString());
      if (branch) {
        params.set("branch", branch);
      } else {
        params.delete("branch");
      }
      params.delete("sourcePath");
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  const { client: goSvcClient } = useGoSvcClient();
  const [keepApprovedTranslations, setKeepApprovedTranslations] = useState(false);
  // Shares its cache with the project settings page, which owns this setting.
  const contentEditorBehaviorQuery = useQuery({
    queryKey: ["project-content-editor-behavior", organizationSlug, projectId],
    queryFn: async () =>
      (await goSvcClient.project.contentEditorBehavior(organizationSlug, projectId))
        .contentEditorBehavior,
    enabled: selectedFiles.length > 0,
    // Read again for each new selection, so a change made in settings is seen.
    staleTime: 0,
  });
  if (selectedFiles.length === 0 && keepApprovedTranslations) {
    setKeepApprovedTranslations(false);
  }
  const offerKeepApprovedTranslations =
    contentEditorBehaviorQuery.data?.approvedTranslationsOnSourceChange === "needs_review";

  const uploadFiles = useMutation({
    mutationFn: async ({ files, keepApproved }: { files: File[]; keepApproved: boolean }) => {
      for (const file of files) {
        const formData = new FormData();
        formData.set("file", file);
        formData.set("sourcePath", sourcePathForFile(file));
        if (keepApproved) formData.set("keepApproved", "true");
        if (!isProviderProject && selectedBranch) {
          formData.set("branch", selectedBranch);
        }

        const response = await fetch(apiPath(organizationSlug, projectId), {
          method: "POST",
          body: formData,
        });

        if (!response.ok) {
          throw await readApiResponseError(
            response,
            intl.formatMessage(messages.uploadFileFailed, {
              sourcePath: sourcePathForFile(file),
            }),
          );
        }
      }
    },
    onSuccess: async (_, { files }) => {
      setKeepApprovedTranslations(false);
      const lastUploadedPath = files.at(-1) ? sourcePathForFile(files.at(-1) as File) : null;
      pageStore.clearSelectedFiles();
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: projectFilesQueryKey(organizationSlug, projectId, undefined, selectedBranch),
        }),
        // A new upload of a sent file can change its sent mark, and one here removes its From mark.
        queryClient.invalidateQueries({
          queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
        }),
        queryClient.invalidateQueries({
          queryKey: translationAsSourceReceiptsQueryKey(organizationSlug, projectId),
        }),
      ]);
      if (lastUploadedPath) {
        setSelectedSourcePath(lastUploadedPath);
      }
      toast.success(intl.formatMessage(messages.uploadSuccess, { count: files.length }));
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.uploadFailed),
      );
    },
  });

  const addSelectedFiles = useCallback(
    (nextFiles: File[]) => {
      pageStore.addSelectedFiles(nextFiles);
    },
    [pageStore],
  );

  const removeSelectedFile = useCallback(
    (file: File) => {
      pageStore.removeSelectedFile(file);
    },
    [pageStore],
  );

  const setLoadedFiles = useCallback(
    (files: ProjectFileRecord[]) => {
      pageStore.setLoadedFiles(files);
    },
    [pageStore],
  );

  const resolvedFiles = useMemo(() => sortFilesByPath(loadedFiles), [loadedFiles]);
  const projectQuery = useProjectPageQuery(organizationSlug, projectId);
  const projectTargetLocales = projectQuery.data?.targetLocales;
  const projectSourceLocale = projectQuery.data?.sourceLocale ?? "en";

  const openFileInCat = useCallback(
    (sourcePath: string) => {
      const file = resolvedFiles.find((entry) => entry.sourcePath === sourcePath);
      if (!file) {
        return;
      }

      const targetLocaleResolution = resolveProjectFileContentEditorTargetLocaleResolution(
        file,
        highlightLocale,
        projectTargetLocales,
      );
      const targetLocale = targetLocaleResolution.targetLocale;
      if (!canOpenProjectFileContentEditor(file) || !targetLocale) {
        toast.error(
          targetLocale
            ? intl.formatMessage(messages.cannotOpenContentEditor)
            : intl.formatMessage(messages.noTargetLocale),
        );
        return;
      }

      if (
        targetLocaleResolution.status === "fallback" &&
        targetLocaleResolution.requestedLocale &&
        targetLocaleResolution.requestedLocale !== targetLocale
      ) {
        toast.warning(
          intl.formatMessage(messages.localeFallbackToast, {
            requestedLocale: targetLocaleResolution.requestedLocale,
            targetLocale,
          }),
        );
      }

      const href = buildProjectFileContentEditorHref(
        organizationSlug,
        projectId,
        file,
        highlightLocale,
        selectedBranch,
        projectTargetLocales,
      );
      if (href) {
        router.push(href);
      }
    },
    [
      highlightLocale,
      intl,
      organizationSlug,
      projectId,
      projectTargetLocales,
      resolvedFiles,
      router,
      selectedBranch,
    ],
  );

  const selectedFileForTree = useMemo(
    () => resolvedFiles.find((file) => file.sourcePath === selectedSourcePath) ?? null,
    [resolvedFiles, selectedSourcePath],
  );
  const nativeSourcePaths = useMemo(
    () => resolvedFiles.filter((entry) => !entry.provider).map((entry) => entry.sourcePath),
    [resolvedFiles],
  );
  const contentEditorOpenHint = selectedFileForTree
    ? (() => {
        const targetLocaleResolution = resolveProjectFileContentEditorTargetLocaleResolution(
          selectedFileForTree,
          highlightLocale,
          projectTargetLocales,
        );
        const targetLocale = targetLocaleResolution.targetLocale;
        if (targetLocale) {
          if (
            targetLocaleResolution.status === "fallback" &&
            targetLocaleResolution.requestedLocale &&
            targetLocaleResolution.requestedLocale !== targetLocale
          ) {
            return intl.formatMessage(messages.localeFallbackHint, {
              requestedLocale: targetLocaleResolution.requestedLocale,
              targetLocale,
            });
          }

          return intl.formatMessage(messages.openContentEditorHint, { targetLocale });
        }

        return intl.formatMessage(messages.noTargetLocale);
      })()
    : null;

  const dialogRequest = pageStore.dialogRequest;
  const [translationAsSourceFile, setTranslationAsSourceFile] = useState<ProjectFileRecord | null>(
    null,
  );
  const [fileToDelete, setFileToDelete] = useState<ProjectFileRecord | null>(null);

  const closeFileDialog = useCallback(() => {
    pageStore.closeAll();
  }, [pageStore]);

  const openFileDialog = useCallback(
    (file: ProjectFileRecord, action: ProjectFileDialogAction) => {
      pageStore.openAction(file, action);
    },
    [pageStore],
  );

  const treeFileActions = useMemo<ProjectFileTreeActionsConfig>(
    () => ({
      organizationSlug,
      projectId,
      highlightLocale,
      projectTargetLocales,
      sourceLocale: projectSourceLocale,
      nativeSourcePaths,
      branch: selectedBranch,
      onViewStrings: (file) => openFileInCat(file.sourcePath),
      onTranslateFile: (file) => openFileDialog(file, "translate"),
      onImportFile: (file) => openFileDialog(file, "import"),
      onDownloadFile: (file) => openFileDialog(file, "download"),
      onSegmentationSettings: (file) => openFileDialog(file, "segmentation"),
      onMessageFormatSettings: (file) => openFileDialog(file, "messageFormat"),
      onImportSettings: (file) => openFileDialog(file, "importSettings"),
      onUseTranslationAsSource: setTranslationAsSourceFile,
      onDeleteFile: setFileToDelete,
    }),
    [
      highlightLocale,
      nativeSourcePaths,
      openFileDialog,
      openFileInCat,
      organizationSlug,
      projectId,
      projectSourceLocale,
      projectTargetLocales,
      selectedBranch,
    ],
  );

  return (
    <>
      {dialogRequest ? (
        <ProjectFileDialogHost
          key={`${dialogRequest.file.sourcePath}:${dialogRequest.action}`}
          file={dialogRequest.file}
          initialAction={dialogRequest.action}
          organizationSlug={organizationSlug}
          projectId={projectId}
          highlightLocale={highlightLocale}
          projectTargetLocales={projectTargetLocales}
          sourceLocale={projectSourceLocale}
          nativeSourcePaths={nativeSourcePaths}
          branch={selectedBranch}
          onClose={closeFileDialog}
        />
      ) : null}
      {translationAsSourceFile ? (
        <UseTranslationAsSourceDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setTranslationAsSourceFile(null);
            }
          }}
          organizationSlug={organizationSlug}
          projectId={projectId}
          sourcePath={translationAsSourceFile.sourcePath}
        />
      ) : null}
      {fileToDelete ? (
        <ProjectFileDeleteDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setFileToDelete(null);
            }
          }}
          organizationSlug={organizationSlug}
          projectId={projectId}
          file={fileToDelete}
          branch={selectedBranch}
          onDeleted={(file) => {
            if (file.sourcePath === selectedSourcePath) {
              setSelectedSourcePath(null);
            }
          }}
        />
      ) : null}
      <ProjectFilesPageContentView
        organizationSlug={organizationSlug}
        projectId={projectId}
        files={[]}
        resolvedFiles={resolvedFiles}
        isFilesLoading={false}
        isFilesFetching={false}
        selectedSourcePath={selectedSourcePath}
        highlightLocale={highlightLocale}
        selectedBranch={selectedBranch}
        projectTargetLocales={projectTargetLocales}
        projectSourceLocale={projectSourceLocale}
        isProviderProject={isProviderProject}
        selectedFiles={selectedFiles}
        isUploading={uploadFiles.isPending}
        onSelectSourcePath={setSelectedSourcePath}
        onSelectBranch={setSelectedBranch}
        onAddSelectedFiles={addSelectedFiles}
        onRemoveSelectedFile={removeSelectedFile}
        offerKeepApprovedTranslations={offerKeepApprovedTranslations}
        keepApprovedTranslations={keepApprovedTranslations}
        onKeepApprovedTranslationsChange={setKeepApprovedTranslations}
        onUploadSelectedFiles={() =>
          uploadFiles.mutate({
            files: selectedFiles,
            keepApproved: offerKeepApprovedTranslations && keepApprovedTranslations,
          })
        }
        filesTree={() => (
          <ProjectFilesTreePanel
            organizationSlug={organizationSlug}
            projectId={projectId}
            selectedSourcePath={selectedSourcePath}
            onSelectSourcePath={setSelectedSourcePath}
            onLoadedFilesChange={setLoadedFiles}
            onActivateFile={openFileInCat}
            contentEditorOpenHint={contentEditorOpenHint}
            fileActions={treeFileActions}
            branch={selectedBranch}
            headerActions={
              <ProjectFilesBranchFilter
                organizationSlug={organizationSlug}
                projectId={projectId}
                selectedBranch={selectedBranch}
                onSelectedBranchChange={setSelectedBranch}
                allowAllBranches={isProviderProject}
              />
            }
          />
        )}
      />
    </>
  );
});

export function ProjectFilesPageContentView({
  organizationSlug,
  projectId,
  files,
  resolvedFiles,
  isFilesLoading,
  isFilesFetching,
  filesError,
  selectedSourcePath,
  highlightLocale: _highlightLocale,
  selectedBranch: _selectedBranch = null,
  projectTargetLocales: _projectTargetLocales,
  projectSourceLocale: _projectSourceLocale = "en",
  isProviderProject: isProviderProjectProp,
  selectedFiles,
  isUploading,
  onSelectSourcePath,
  onSelectBranch: _onSelectBranch,
  onAddSelectedFiles,
  onRemoveSelectedFile,
  offerKeepApprovedTranslations = false,
  keepApprovedTranslations = false,
  onKeepApprovedTranslationsChange,
  onUploadSelectedFiles,
  renderError = defaultRenderFilesError,
  renderFilesTree = defaultRenderFilesTree,
  filesTree,
}: {
  organizationSlug: string;
  projectId: string;
  files: ProjectFileRecord[];
  resolvedFiles?: ProjectFileRecord[];
  isFilesLoading: boolean;
  isFilesFetching: boolean;
  filesError?: unknown;
  selectedSourcePath: string | null;
  highlightLocale: string | null;
  selectedBranch?: string | null;
  projectTargetLocales?: readonly string[] | null;
  projectSourceLocale?: string;
  isProviderProject?: boolean;
  selectedFiles: File[];
  isUploading: boolean;
  onSelectSourcePath: (sourcePath: string | null) => void;
  onSelectBranch?: (branch: string | null) => void;
  onAddSelectedFiles: (files: File[]) => void;
  onRemoveSelectedFile: (file: File) => void;
  /** Show the checkbox that keeps approved translations approved for this upload. */
  offerKeepApprovedTranslations?: boolean;
  keepApprovedTranslations?: boolean;
  onKeepApprovedTranslationsChange?: (keep: boolean) => void;
  onUploadSelectedFiles: () => void;
  renderError?: ProjectFilesErrorRenderer;
  renderFilesTree?: ProjectFilesTreeRenderer;
  filesTree?: (selectedFile: ProjectFileRecord | null) => ReactNode;
}) {
  const intl = useIntl();
  const inputRef = useRef<HTMLInputElement>(null);
  const displayFiles = filesTree ? (resolvedFiles ?? files) : files;
  const selectedFile = useMemo(
    () => displayFiles.find((file) => file.sourcePath === selectedSourcePath) ?? null,
    [displayFiles, selectedSourcePath],
  );
  const projectCapabilities = getProjectWorkspaceCapabilities({ projectId });
  const isProviderProject = isProviderProjectProp ?? projectCapabilities.isProviderProject;
  const canUploadFiles = projectCapabilities.canUploadFiles;

  return (
    <ProjectPageShell className="gap-4">
      <ProjectSectionHeader
        icon={FileIcon}
        section={intl.formatMessage(messages.sectionTitle)}
        actions={
          canUploadFiles ? (
            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isUploading}
              className="w-full sm:w-fit"
            >
              <UploadSimpleIcon />
              <FormattedMessage {...messages.addFiles} />
            </Button>
          ) : null
        }
      />

      {canUploadFiles ? (
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={FILE_ACCEPT}
          className="sr-only"
          onChange={(event) => {
            const nextFiles = Array.from(event.target.files ?? []);
            onAddSelectedFiles(nextFiles);
            event.currentTarget.value = "";
          }}
        />
      ) : null}

      {canUploadFiles && selectedFiles.length > 0 ? (
        <section className="rounded-lg border border-border bg-muted p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <ProjectSectionTitle>
                <FormattedMessage {...messages.readyToUpload} />
              </ProjectSectionTitle>
              <TypographyP className="mt-1" size="small" tone="subtle">
                <FormattedMessage
                  {...messages.filesSelected}
                  values={{ count: selectedFiles.length, max: MAX_UPLOAD_FILES }}
                />
              </TypographyP>
            </div>
            <Button
              type="button"
              disabled={isUploading}
              onClick={onUploadSelectedFiles}
              className="w-full sm:w-fit"
            >
              {isUploading ? <Spinner /> : <UploadSimpleIcon />}
              {isUploading ? (
                <FormattedMessage {...messages.uploading} />
              ) : (
                <FormattedMessage {...messages.upload} />
              )}
            </Button>
          </div>
          {offerKeepApprovedTranslations ? (
            <div className="mt-3 flex items-start gap-2">
              <Checkbox
                id="keep-approved-translations"
                aria-describedby="keep-approved-translations-help"
                className="mt-0.5"
                checked={keepApprovedTranslations}
                disabled={isUploading}
                onCheckedChange={(checked) => onKeepApprovedTranslationsChange?.(checked === true)}
              />
              <div className="min-w-0">
                <label htmlFor="keep-approved-translations" className="text-sm font-medium">
                  <FormattedMessage {...messages.keepApprovedTranslations} />
                </label>
                <TypographyP id="keep-approved-translations-help" size="xsmall" tone="subtle">
                  <FormattedMessage {...messages.keepApprovedTranslationsHelp} />
                </TypographyP>
              </div>
            </div>
          ) : null}
          <ul className="mt-3 divide-y divide-border rounded-md border border-border bg-background">
            {selectedFiles.map((file) => (
              <li key={fileKey(file)} className="flex items-center justify-between gap-3 px-3 py-2">
                <div className="min-w-0">
                  <TypographyP className="font-mono" lineClamp={1} size="small" tone="content">
                    {sourcePathForFile(file)}
                  </TypographyP>
                  <TypographyP size="xsmall" tone="subtle">
                    {formatBytes(file.size, intl)}
                  </TypographyP>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={isUploading}
                  onClick={() => onRemoveSelectedFile(file)}
                >
                  <FormattedMessage {...messages.remove} />
                </Button>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="flex min-h-64 flex-col overflow-hidden rounded-lg border border-border bg-muted">
        {filesTree ? (
          <div className="flex min-h-0 flex-1 flex-col">{filesTree(selectedFile)}</div>
        ) : (
          <>
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3">
              <div>
                <ProjectSectionTitle>
                  <FormattedMessage {...messages.projectFilesTitle} />
                </ProjectSectionTitle>
                <TypographyP className="mt-0.5" size="small" tone="subtle">
                  {isFilesLoading ? (
                    <FormattedMessage {...messages.loading} />
                  ) : filesError ? (
                    <FormattedMessage {...messages.couldNotLoad} />
                  ) : (
                    <FormattedMessage {...messages.fileCount} values={{ count: files.length }} />
                  )}
                </TypographyP>
              </div>
              {isFilesFetching && !isFilesLoading ? <Spinner /> : null}
            </header>

            <div className="flex min-h-0 flex-1 flex-col">
              {isFilesLoading ? (
                <TypographyP className="p-4" size="small" tone="subtle">
                  <FormattedMessage {...messages.loadingFiles} />
                </TypographyP>
              ) : filesError ? (
                <div className="p-4">{renderError({ organizationSlug, error: filesError })}</div>
              ) : files.length === 0 ? (
                <div className="flex flex-col gap-2 p-4">
                  <TypographyP size="small" weight="medium" tone="content">
                    <FormattedMessage {...messages.noFilesYet} />
                  </TypographyP>
                  <TypographyP size="small" tone="subtle">
                    {isProviderProject ? (
                      <FormattedMessage {...messages.noProviderFiles} />
                    ) : (
                      <FormattedMessage {...messages.noNativeFiles} />
                    )}
                  </TypographyP>
                </div>
              ) : (
                <div className="min-h-0 flex-1 p-2">
                  {renderFilesTree({
                    files,
                    selectedSourcePath,
                    onSelectFile: onSelectSourcePath,
                  })}
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </ProjectPageShell>
  );
}
