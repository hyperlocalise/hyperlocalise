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
import { useProjectAiDisabledBy } from "@/lib/ai/use-project-ai-disabled-by";
import { useCallback, useEffect, useMemo, useState } from "react";
import { observer } from "mobx-react-lite";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { GlobeIcon, TranslateIcon } from "@phosphor-icons/react";
import { toast } from "sonner";
import { FormattedMessage, useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { Button } from "@/components/ui/button";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Box } from "@/components/ui/layout/box";
import { AiFeatureAction } from "@/components/billing/ai-feature-action";
import { LocaleMenu } from "@/components/locale-menu/locale-menu";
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
  useProjectPageQuery,
} from "../../_components/project-page-shell";
import { ProjectFileActionDialogs } from "./project-file-action-dialogs";
import { ProjectFileDeleteDialog } from "./project-file-delete-dialog";
import { ProjectFileMoveDialog } from "./project-file-move-dialog";
import { ImportTranslationsDialog } from "./import-translations-dialog";
import type { StartedTranslationImport } from "@/packages/files/importing-translations/translation-import-results";
import type { FileActions } from "@/packages/files/browsing-files/file-actions";
import { ProjectFilesBranchFilter, useIsProjectBranchMissing } from "./project-files-branch-filter";
import { AddFilesButton } from "@/packages/files/uploading-files/add-files-button";
import { FilesToUpload } from "@/packages/files/uploading-files/files-to-upload";
import { BranchNotFound } from "@/packages/projects/managing-branches/branch-not-found";
import { ALL_LANGUAGES } from "@/lib/projects/project-file-progress";
import { useProjectFileUploads } from "./use-project-file-uploads";
import { ProjectFilesTreePanel, sortFilesByPath } from "./project-files-tree-panel";
import { projectFilesPageContentMessages as messages } from "./project-files-page-content.messages";
import {
  buildProjectFileActionCapabilities,
  useProjectFileActions,
} from "./use-project-file-actions";
import { sentFilesMessages } from "@/packages/files/browsing-files/sent-files.messages";
import { UseTranslationAsSourceDialog } from "./use-translation-as-source-dialog";
import type { ProjectFileDialogAction } from "../store/project-files-page-store";
import {
  ProjectFilesPageStoreProvider,
  useProjectFilesPageStore,
} from "../store/project-files-store-context";

const FILE_ACCEPT = getSupportedSourceUploadAccept();
const EMPTY_LOCALES: readonly string[] = [];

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
  canApproveImports,
  onDone,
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
  canApproveImports: boolean;
  onDone: (label: string) => void;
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

  return (
    <ProjectFileActionDialogs
      file={file}
      actions={actions}
      canApproveImports={canApproveImports}
      onDone={onDone}
    />
  );
}

export function ProjectFilesPageContent({
  organizationSlug,
  projectId,
  canImportTranslations = true,
  canApproveImports = true,
  canUploadSources = true,
}: {
  organizationSlug: string;
  projectId: string;
  /** Whether the person's role may import translated files. */
  canImportTranslations?: boolean;
  /** Whether the person's role may approve translations on import. */
  canApproveImports?: boolean;
  /** Whether the person's role may upload source files, and change, move or delete them. */
  canUploadSources?: boolean;
}) {
  return (
    <ProjectFilesPageStoreProvider organizationSlug={organizationSlug} projectId={projectId}>
      <ProjectFilesPageContentInner
        canImportTranslations={canImportTranslations}
        canApproveImports={canApproveImports}
        canUploadSources={canUploadSources}
      />
    </ProjectFilesPageStoreProvider>
  );
}

const ProjectFilesPageContentInner = observer(function ProjectFilesPageContentInner({
  canImportTranslations,
  canApproveImports,
  canUploadSources,
}: {
  canImportTranslations: boolean;
  canApproveImports: boolean;
  canUploadSources: boolean;
}) {
  const intl = useIntl();
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const pageStore = useProjectFilesPageStore();
  const organizationSlug = pageStore.organizationSlug;
  const projectId = pageStore.projectId;
  const loadedFiles = pageStore.loadedFiles;

  const selectedSourcePath = searchParams.get("sourcePath");
  const localeParam = searchParams.get("locale");
  const highlightLocale = localeParam === ALL_LANGUAGES ? null : localeParam;
  const selectedBranchParam = searchParams.get("branch");
  const projectCapabilities = getProjectWorkspaceCapabilities({ projectId: pageStore.projectId });
  const isProviderProject = projectCapabilities.isProviderProject;
  const canUploadFiles = projectCapabilities.canUploadFiles && canUploadSources;
  const selectedBranch = isProviderProject
    ? selectedBranchParam
    : selectedBranchParam || DEFAULT_PROJECT_BRANCH_NAME;
  const isBranchMissing = useIsProjectBranchMissing({
    organizationSlug,
    projectId,
    branch: selectedBranch,
    enabled: !isProviderProject,
  });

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

  const setHighlightLocale = useCallback(
    (locale: string) => {
      const params = new URLSearchParams(searchParams.toString());
      params.set("locale", locale);
      router.replace(`${pathname}?${params.toString()}`, { scroll: false });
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

  const aiDisabledBy = useProjectAiDisabledBy({ organizationSlug, projectId });
  // What was just done to a file, on its row. A place of "" is the title of the list.
  const fileDone = useDoneMark();
  const [importDialog, setImportDialog] = useState<{
    initialImports?: readonly StartedTranslationImport[];
  } | null>(null);

  const setLoadedFiles = useCallback(
    (files: ProjectFileRecord[]) => {
      pageStore.setLoadedFiles(files);
    },
    [pageStore],
  );

  const resolvedFiles = useMemo(() => sortFilesByPath(loadedFiles), [loadedFiles]);
  const projectQuery = useProjectPageQuery(organizationSlug, projectId);
  const projectTargetLocales = projectQuery.data?.targetLocales;
  const { refetch: refetchProject } = projectQuery;
  // A TMS project can't add its languages up: that would take a request for each language.
  const canShowAllLanguages = !isProviderProject && (projectTargetLocales?.length ?? 0) > 1;
  const showsAllLanguages = canShowAllLanguages && localeParam === ALL_LANGUAGES;
  // Without a choice, the work left is that of the project's first language.
  const progressLocale =
    projectTargetLocales?.find((locale) => locale === highlightLocale) ??
    projectTargetLocales?.[0] ??
    null;
  const projectSourceLocale = projectQuery.data?.sourceLocale ?? "en";

  const openFailure = useFailureNotice();
  const { show: showOpenFailure } = openFailure;
  const openFileInCat = useCallback(
    async (sourcePath: string) => {
      const file = resolvedFiles.find((entry) => entry.sourcePath === sourcePath);
      if (!file) {
        return;
      }

      // The files can load before the project, which names a native file's languages. While the
      // project is loading, this waits for that request.
      const targetLocales =
        projectTargetLocales ??
        (file.provider ? undefined : (await refetchProject()).data?.targetLocales);

      const targetLocaleResolution = resolveProjectFileContentEditorTargetLocaleResolution(
        file,
        highlightLocale,
        targetLocales,
      );
      const targetLocale = targetLocaleResolution.targetLocale;
      if (!canOpenProjectFileContentEditor(file) || !targetLocale) {
        showOpenFailure(
          intl.formatMessage(messages.openFileFailed, {
            filename: sourcePath.split("/").pop() || sourcePath,
          }),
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
        targetLocales,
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
      refetchProject,
      resolvedFiles,
      router,
      selectedBranch,
      showOpenFailure,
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
  const { addFiles, filesToUpload } = useProjectFileUploads({
    isProviderProject,
    projectName: projectQuery.data?.name,
    branch: selectedBranch,
    sourceLocale: projectQuery.data?.sourceLocale,
    targetLocales: projectTargetLocales,
    isProjectLoading: projectQuery.isLoading,
    canApproveImports,
    onUploaded: (sourcePaths, label) => {
      setSelectedSourcePath(sourcePaths.at(-1) ?? null);
      // One file says it on its row. Several say it once, at the title of the list they are in.
      if (label) fileDone.show(label, sourcePaths.length === 1 ? (sourcePaths[0] ?? "") : "");
    },
    onImportsStarted: (initialImports) => setImportDialog({ initialImports }),
  });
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

        // Until the project is loaded, its languages are not known.
        return projectQuery.isLoading ? null : intl.formatMessage(messages.noTargetLocale);
      })()
    : null;

  const dialogRequest = pageStore.dialogRequest;
  const [translationAsSourceFile, setTranslationAsSourceFile] = useState<ProjectFileRecord | null>(
    null,
  );
  const [fileToDelete, setFileToDelete] = useState<ProjectFileRecord | null>(null);
  const [deletedFile, setDeletedFile] = useState<ProjectFileRecord | null>(null);
  const [fileToMove, setFileToMove] = useState<ProjectFileRecord | null>(null);

  const closeFileDialog = useCallback(() => {
    pageStore.closeAll();
  }, [pageStore]);

  const openFileDialog = useCallback(
    (file: ProjectFileRecord, action: ProjectFileDialogAction) => {
      pageStore.openAction(file, action);
    },
    [pageStore],
  );

  const treeFileActions = useMemo<FileActions<ProjectFileRecord>>(
    () => ({
      capabilitiesOf: (file) =>
        buildProjectFileActionCapabilities({
          organizationSlug,
          projectId,
          file,
          highlightLocale,
          projectTargetLocales,
          branch: selectedBranch,
          intl,
        }),
      renderAiAction: (action) => (
        <AiFeatureAction
          organizationSlug={organizationSlug}
          projectAiDisabledBy={aiDisabledBy}
          variant="ghost"
          size="sm"
          className="w-full justify-start rounded-xl"
        >
          {action}
        </AiFeatureAction>
      ),
      onViewStrings: (file) => openFileInCat(file.sourcePath),
      onTranslateFile: (file) => openFileDialog(file, "translate"),
      onImportFile: canImportTranslations ? (file) => openFileDialog(file, "import") : undefined,
      onDownloadFile: (file) => openFileDialog(file, "download"),
      // The server refuses these from the same roles that may not upload source files.
      ...(canUploadSources
        ? {
            onSegmentationSettings: (file) => openFileDialog(file, "segmentation"),
            onMessageFormatSettings: (file) => openFileDialog(file, "messageFormat"),
            onImportSettings: (file) => openFileDialog(file, "importSettings"),
            onUseTranslationAsSource: setTranslationAsSourceFile,
            onMoveFile: setFileToMove,
            onDeleteFile: setFileToDelete,
          }
        : {}),
    }),
    [
      aiDisabledBy,
      canUploadSources,
      canImportTranslations,
      highlightLocale,
      intl,
      openFileDialog,
      openFileInCat,
      organizationSlug,
      projectId,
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
          canApproveImports={canApproveImports}
          onDone={(label) => fileDone.show(label, dialogRequest.file.sourcePath)}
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
          onSent={() =>
            fileDone.show(
              intl.formatMessage(sentFilesMessages.sent),
              translationAsSourceFile.sourcePath,
            )
          }
        />
      ) : null}
      {fileToMove ? (
        <ProjectFileMoveDialog
          open
          onOpenChange={(open) => {
            if (!open) {
              setFileToMove(null);
            }
          }}
          organizationSlug={organizationSlug}
          projectId={projectId}
          file={fileToMove}
          otherPaths={resolvedFiles.map(({ sourcePath }) => sourcePath)}
          branch={selectedBranch}
          onMoved={(file, sourcePath) => {
            if (file.sourcePath === selectedSourcePath) {
              setSelectedSourcePath(sourcePath);
            }
            fileDone.show(intl.formatMessage(doneMarkMessages.moved), sourcePath);
          }}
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
            setDeletedFile(file);
            fileDone.show(intl.formatMessage(doneMarkMessages.deleted), file.sourcePath);
          }}
        />
      ) : null}
      <ImportTranslationsDialog
        open={importDialog !== null}
        onOpenChange={(open) => {
          if (!open) setImportDialog(null);
        }}
        organizationSlug={organizationSlug}
        projectId={projectId}
        sourcePaths={nativeSourcePaths}
        targetLocales={projectTargetLocales ?? EMPTY_LOCALES}
        sourceLocale={projectSourceLocale}
        branch={selectedBranch}
        initialImports={importDialog?.initialImports}
        canApprove={canApproveImports}
      />
      <ProjectPageShell>
        <ProjectSectionHeader
          section={intl.formatMessage(messages.sectionTitle)}
          actions={
            projectCapabilities.canUploadFiles && !isBranchMissing ? (
              <>
                {canImportTranslations && !isProviderProject ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setImportDialog({})}
                    disabled={filesToUpload.uploading}
                  >
                    <TranslateIcon />
                    <FormattedMessage {...messages.importTranslations} />
                  </Button>
                ) : null}
                {canUploadFiles ? (
                  <AddFilesButton
                    accept={FILE_ACCEPT}
                    disabled={filesToUpload.uploading}
                    onAddFiles={addFiles}
                  />
                ) : null}
              </>
            ) : null
          }
        />
        {isBranchMissing ? (
          <BranchNotFound
            branch={selectedBranch}
            defaultBranch={DEFAULT_PROJECT_BRANCH_NAME}
            onViewDefaultBranch={() => setSelectedBranch(DEFAULT_PROJECT_BRANCH_NAME)}
          />
        ) : (
          <>
            {canUploadFiles && filesToUpload.files.length > 0 ? (
              <FilesToUpload {...filesToUpload} />
            ) : null}
            <Box
              tagName="section"
              display="flex"
              minHeight="frame"
              flexDirection="column"
              overflow="hidden"
              borderRadius="medium"
              border="standard"
              background="muted"
            >
              <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
                <ProjectFilesTreePanel
                  organizationSlug={organizationSlug}
                  projectId={projectId}
                  selectedSourcePath={selectedSourcePath}
                  onSelectSourcePath={(sourcePath) => {
                    setSelectedSourcePath(sourcePath);
                    openFailure.clear();
                  }}
                  onLoadedFilesChange={setLoadedFiles}
                  onActivateFile={openFileInCat}
                  contentEditorOpenHint={contentEditorOpenHint}
                  fileActions={treeFileActions}
                  branch={selectedBranch}
                  canUploadSources={canUploadSources}
                  uploadedMark={fileDone.markAt()}
                  doneLabelAt={fileDone.labelAt}
                  deletedFile={
                    deletedFile && fileDone.labelAt(deletedFile.sourcePath) ? deletedFile : null
                  }
                  locale={showsAllLanguages ? ALL_LANGUAGES : progressLocale}
                  headerActions={
                    <>
                      {progressLocale ? (
                        <LocaleMenu
                          name={intl.formatMessage(messages.progressLanguage)}
                          value={showsAllLanguages ? null : progressLocale}
                          locales={projectTargetLocales ?? EMPTY_LOCALES}
                          all={
                            canShowAllLanguages
                              ? {
                                  label: intl.formatMessage(messages.allLanguages),
                                  onSelect: () => setHighlightLocale(ALL_LANGUAGES),
                                }
                              : undefined
                          }
                          icon={<GlobeIcon />}
                          onValueChange={setHighlightLocale}
                          showCaret
                        />
                      ) : null}
                      <ProjectFilesBranchFilter
                        organizationSlug={organizationSlug}
                        projectId={projectId}
                        selectedBranch={selectedBranch}
                        onSelectedBranchChange={setSelectedBranch}
                        allowAllBranches={isProviderProject}
                      />
                    </>
                  }
                />
                {openFailure.notice ? (
                  <Box flexSize="fixed" padding="1.5u">
                    {openFailure.notice}
                  </Box>
                ) : null}
              </Box>
            </Box>
          </>
        )}
      </ProjectPageShell>
    </>
  );
});
