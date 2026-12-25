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
import { fileKindAndSize, FileRow } from "@/components/ui/file-drop-area";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { useProjectAiDisabledBy } from "@/lib/ai/use-project-ai-disabled-by";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { observer } from "mobx-react-lite";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowsLeftRightIcon,
  GitBranchIcon,
  GlobeIcon,
  TranslateIcon,
  UploadSimpleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { FormattedMessage, useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import { TmsUserConnectionErrorPanel } from "@/components/app-shell/tms-user-connection-prompt";
import { isTmsUserConnectionRequiredError } from "@/lib/providers/credentials/tms-user-connection-shared";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from "@/components/ui/empty";
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Badge } from "@/components/ui/badge";
import { Box } from "@/components/ui/layout/box";
import { AiFeatureAction } from "@/components/billing/ai-feature-action";
import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Spinner } from "@/components/ui/spinner";
import { TypographyP } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { getProjectWorkspaceCapabilities } from "@/lib/projects/workspace-resource-capabilities";
import {
  buildProjectFileContentEditorHref,
  canOpenProjectFileContentEditor,
  resolveProjectFileContentEditorTargetLocaleResolution,
} from "@/lib/projects/project-file-content-editor-routing";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  inspectBilingualFile,
  isDifferentLanguage,
  matchProjectLocale,
  readFileSourceLocale,
  type BilingualFileSummary,
} from "@/lib/projects/files/bilingual-file-inspection";
import {
  allowedTranslationImportProtections,
  TranslationImportOptions,
} from "@/packages/files/importing-translations/translation-import-options";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { startTranslationImport } from "@/lib/projects/files/translation-import-client";
import { uploadProjectFile } from "@/lib/projects/files/project-upload-client";
import { getSupportedSourceUploadAccept } from "@/lib/translation/file-formats";
import { List, ListItem } from "@/components/ui/list";
import { Language, LanguageList } from "@/components/ui/language";

import {
  ProjectPageShell,
  ProjectSectionHeader,
  ProjectSectionTitle,
  useProjectPageQuery,
} from "../../_components/project-page-shell";
import { ProjectFileActionDialogs } from "./project-file-action-dialogs";
import { ProjectFileDeleteDialog } from "./project-file-delete-dialog";
import { ProjectFileMoveDialog } from "./project-file-move-dialog";
import { ImportTranslationsDialog } from "./import-translations-dialog";
import { importTranslationsDialogMessages } from "@/packages/files/importing-translations/import-translations-dialog.messages";
import type { StartedTranslationImport } from "@/packages/files/importing-translations/translation-import-results";
import type { FileActions } from "@/packages/files/browsing-files/file-actions";
import { ProjectFilesBranchFilter, useIsProjectBranchMissing } from "./project-files-branch-filter";
import { ProjectFilesEmpty } from "@/packages/files/browsing-files/project-files-empty";
import {
  ALL_LANGUAGES,
  ProjectFilesTreePanel,
  projectFilesQueryKey,
  sortFilesByPath,
} from "./project-files-tree-panel";
import { ProjectFilesTable } from "@/packages/files/browsing-files/project-files-table";
import { projectFilesPageContentMessages as messages } from "./project-files-page-content.messages";
import {
  buildProjectFileActionCapabilities,
  useProjectFileActions,
} from "./use-project-file-actions";
import {
  translationAsSourceReceiptsQueryKey,
  translationAsSourceSendsQueryKey,
} from "./translation-as-source-sent-mark";
import { sentFilesMessages } from "@/packages/files/browsing-files/sent-files.messages";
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

/** A file does not always say what language it is in. */
function languageOrUnknown(locale: string | null | undefined) {
  return locale ? <Language locale={locale} show="code" /> : "?";
}

const FILE_ACCEPT = getSupportedSourceUploadAccept();
const MAX_UPLOAD_FILES = PROJECT_FILES_MAX_UPLOAD;
const EMPTY_LOCALES: readonly string[] = [];

/**
 * A picked XLIFF file or String Catalog that already carries translations, and whether to
 * import them along with the source.
 */
export type BilingualUploadOption = {
  summary: BilingualFileSummary;
  /** Project target locales the file translates, with how many units each has. */
  locales: Array<{ locale: string; translatedUnits: number }>;
  /** Locales the file translates that the project does not. */
  skippedLocales: string[];
  include: boolean;
};

/** Pairs a picked file's translated locales with the project's target locales. */
export function bilingualUploadOption(
  summary: BilingualFileSummary,
  targetLocales: readonly string[],
  include: boolean,
): BilingualUploadOption {
  const locales: BilingualUploadOption["locales"] = [];
  const skippedLocales: string[] = [];
  for (const target of summary.targets) {
    if (target.translatedUnits === 0) continue;
    const locale = matchProjectLocale(target.locale, targetLocales);
    if (locale && !locales.some((entry) => entry.locale === locale)) {
      locales.push({ locale, translatedUnits: target.translatedUnits });
    } else if (!locale && target.locale) {
      skippedLocales.push(target.locale);
    }
  }
  return { summary, locales, skippedLocales, include: include && locales.length > 0 };
}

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
    <ProjectFilesTable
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
      <TypographyP tone="critical" size="small" weight="medium">
        <FormattedMessage {...messages.filesFailedToLoad} />
      </TypographyP>
      <Box paddingTop="0.5u">
        <TypographyP size="small" tone="subtle">
          {error instanceof Error ? error.message : intl.formatMessage(messages.loadFailedFallback)}
        </TypographyP>
      </Box>
    </>
  );
}

function defaultRenderFilesError(props: Parameters<ProjectFilesErrorRenderer>[0]) {
  return <DefaultRenderFilesError {...props} />;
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
  const queryClient = useQueryClient();
  const pageStore = useProjectFilesPageStore();
  const organizationSlug = pageStore.organizationSlug;
  const projectId = pageStore.projectId;
  const selectedFiles = pageStore.selectedFiles;
  const loadedFiles = pageStore.loadedFiles;

  const selectedSourcePath = searchParams.get("sourcePath");
  const localeParam = searchParams.get("locale");
  const highlightLocale = localeParam === ALL_LANGUAGES ? null : localeParam;
  const selectedBranchParam = searchParams.get("branch");
  const projectCapabilities = getProjectWorkspaceCapabilities({ projectId: pageStore.projectId });
  const isProviderProject = projectCapabilities.isProviderProject;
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

  const { client: goSvcClient } = useGoSvcClient();
  const aiDisabledBy = useProjectAiDisabledBy({ organizationSlug, projectId });
  const [keepApprovedTranslations, setKeepApprovedTranslations] = useState(false);
  const [deleteMissingKeys, setDeleteMissingKeys] = useState(false);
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
  if (selectedFiles.length === 0 && deleteMissingKeys) {
    setDeleteMissingKeys(false);
  }
  const offerKeepApprovedTranslations =
    contentEditorBehaviorQuery.data?.approvedTranslationsOnSourceChange === "needs_review";

  // Picked XLIFF files that already carry translations, read once per selection.
  const [bilingualSummaries, setBilingualSummaries] = useState<
    ReadonlyMap<string, BilingualFileSummary>
  >(() => new Map());
  /** The source locale each picked file names, or null. A file not in here is still being read. */
  const [fileSourceLocales, setFileSourceLocales] = useState<ReadonlyMap<string, string | null>>(
    () => new Map(),
  );
  const [bilingualExcluded, setBilingualExcluded] = useState<ReadonlySet<string>>(() => new Set());
  const [bilingualImportStatus, setBilingualImportStatus] = useState<TranslationImportStatus>(
    defaultTranslationImportStatus,
  );
  const [bilingualImportProtections, setBilingualImportProtections] =
    useState<TranslationImportProtections>(defaultTranslationImportProtections);
  const [importDialog, setImportDialog] = useState<{
    initialImports?: readonly StartedTranslationImport[];
  } | null>(null);
  const selectedFilesKey = selectedFiles.map(fileKey).join("\n");
  useEffect(() => {
    let cancelled = false;
    const files = [...selectedFiles];
    void Promise.all(
      files.map(
        async (file) =>
          [
            fileKey(file),
            await inspectBilingualFile(file).catch(() => null),
            await readFileSourceLocale(file).catch(() => null),
          ] as const,
      ),
    ).then((entries) => {
      if (cancelled) return;
      const summaries = new Map<string, BilingualFileSummary>();
      for (const [key, summary] of entries) {
        if (summary) summaries.set(key, summary);
      }
      setBilingualSummaries(summaries);
      setFileSourceLocales(new Map(entries.map(([key, , sourceLocale]) => [key, sourceLocale])));
    });
    return () => {
      cancelled = true;
    };
    // selectedFilesKey changes whenever the observable selection does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFilesKey]);

  const refreshUploadedFiles = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: projectFilesQueryKey(organizationSlug, projectId, undefined, selectedBranch),
      }),
      queryClient.invalidateQueries({
        queryKey: ["project-file-progress", organizationSlug, projectId],
      }),
      // A new upload of a sent file can change its sent mark, and one here removes its From mark.
      queryClient.invalidateQueries({
        queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
      }),
      queryClient.invalidateQueries({
        queryKey: translationAsSourceReceiptsQueryKey(organizationSlug, projectId),
      }),
    ]);

  // What was just done to a file, on its row. A place of "" is the title of the list.
  const fileDone = useDoneMark();
  const uploadResult = useSelectionResult();
  const uploadFailure = useFailureNotice();
  const uploadRun = useBulkRun<"upload">();
  const uploadFiles = useMutation({
    onMutate: () => {
      uploadResult.clear();
      uploadFailure.clear();
    },
    mutationFn: async ({
      files,
      keepApproved,
      deleteMissingKeys,
      translationImports,
    }: {
      files: File[];
      keepApproved: boolean;
      /** Delete the keys each file no longer has, instead of hiding them. */
      deleteMissingKeys: boolean;
      /** Bilingual files whose translations import once their source is read. */
      translationImports: Array<{
        file: File;
        locale: string;
        status: TranslationImportStatus;
        protections: TranslationImportProtections;
      }>;
    }) => {
      // Files dropped together share one id, so a workflow set to run once per upload starts one
      // run for the drop. A file on its own is its own batch and needs none.
      const uploadBatchId = files.length > 1 ? `files-page-${crypto.randomUUID()}` : null;
      const started: StartedTranslationImport[] = [];
      const uploadSource = async (file: File) => {
        const fallbackMessage = intl.formatMessage(messages.uploadFileFailed, {
          sourcePath: sourcePathForFile(file),
        });
        try {
          const uploadId = await uploadProjectFile(goSvcClient, {
            organizationSlug,
            projectId,
            purpose: "project_source",
            file,
            fallbackMessage,
          });
          await goSvcClient.project.uploadFile(organizationSlug, projectId, {
            uploadId,
            sourcePath: sourcePathForFile(file),
            branch: !isProviderProject && selectedBranch ? selectedBranch : null,
            keepApproved,
            deleteMissingKeys,
            workflowRunId: uploadBatchId,
            uploadSurface: "files_page",
          });
        } catch (error) {
          const reason = goSvcErrorMessage(error, fallbackMessage);
          throw new Error(
            reason === fallbackMessage
              ? fallbackMessage
              : intl.formatMessage(messages.uploadFileFailedWithReason, {
                  sourcePath: sourcePathForFile(file),
                  reason,
                }),
            { cause: error },
          );
        }
      };
      // An import that can't start is listed with the other imports. Its source file is saved, so
      // it must not send the file again.
      const startImport = async ({
        file,
        locale,
        status,
        protections,
      }: (typeof translationImports)[number]) => {
        const sourcePath = sourcePathForFile(file);
        const key = `${fileKey(file)}:${locale}`;
        try {
          const { id } = await startTranslationImport(goSvcClient, {
            organizationSlug,
            projectId,
            file,
            sourcePath,
            locale,
            status,
            protections,
            branch: isProviderProject ? null : selectedBranch,
            fallbackMessage: intl.formatMessage(importTranslationsDialogMessages.importFailed),
          });
          started.push({ key, sourcePath, locale, importId: id, startError: null });
        } catch (error) {
          started.push({
            key,
            sourcePath,
            locale,
            importId: null,
            startError:
              error instanceof Error && error.message
                ? error.message
                : intl.formatMessage(importTranslationsDialogMessages.importFailed),
          });
        }
      };
      const result = await uploadRun.run("upload", {
        items: [...files],
        run: async ([file]) => {
          await uploadSource(file);
          // The import waits for the source to be read, so it can start right away.
          for (const translationImport of translationImports) {
            if (translationImport.file === file) await startImport(translationImport);
          }
        },
      });
      return { result, started };
    },
    onSuccess: async ({ result, started }) => {
      // Files that did not upload stay in the list with their options, so Upload sends only those.
      for (const file of result.succeeded) pageStore.removeSelectedFile(file);
      if (result.failed.length + result.skipped.length === 0) {
        setKeepApprovedTranslations(false);
        setDeleteMissingKeys(false);
        setBilingualExcluded(new Set());
        setBilingualImportStatus(defaultTranslationImportStatus);
        setBilingualImportProtections(defaultTranslationImportProtections);
      }
      if (started.length > 0) {
        setImportDialog({ initialImports: started });
      }
      await refreshUploadedFiles();
      const lastUploaded = result.succeeded.at(-1);
      if (lastUploaded) {
        setSelectedSourcePath(sourcePathForFile(lastUploaded));
      }
      const succeeded = result.succeeded.length;
      const failed = result.failed.length;
      const uploaded = intl.formatMessage(messages.uploadSuccess, { count: succeeded });
      if (failed + result.skipped.length === 0) {
        // One file says it on its row. Several say it once, at the title of the list they are in.
        fileDone.show(
          uploaded,
          succeeded === 1 && lastUploaded ? sourcePathForFile(lastUploaded) : "",
        );
        return;
      }
      const reason =
        result.firstError instanceof Error
          ? result.firstError.message
          : intl.formatMessage(messages.uploadFailed);
      if (succeeded === 0 && result.skipped.length === 0) {
        if (failed === 1) uploadFailure.show(reason);
        else uploadFailure.show(intl.formatMessage(messages.uploadNone, { count: failed }), reason);
        return;
      }
      uploadResult.show({
        title: succeeded > 0 ? uploaded : undefined,
        reasons: [
          ...(failed > 0
            ? [
                failed === 1 ? reason : intl.formatMessage(messages.uploadNone, { count: failed }),
                ...(failed === 1 ? [] : [reason]),
              ]
            : []),
          ...(result.skipped.length > 0
            ? [intl.formatMessage(messages.uploadStopped, { count: result.skipped.length })]
            : []),
        ],
      });
    },
  });

  const { clear: clearUploadResult } = uploadResult;
  const { clear: clearUploadFailure } = uploadFailure;
  const addSelectedFiles = useCallback(
    (nextFiles: File[]) => {
      clearUploadResult();
      clearUploadFailure();
      pageStore.addSelectedFiles(nextFiles);
    },
    [clearUploadFailure, clearUploadResult, pageStore],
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
  // A provider project's files belong to its TMS, which knows their languages.
  const isCheckingSelectedFiles =
    !isProviderProject &&
    (projectQuery.isLoading || selectedFiles.some((file) => !fileSourceLocales.has(fileKey(file))));
  const wrongSourceLocales = useMemo(() => {
    const wrong = new Map<string, string>();
    if (isProviderProject) return wrong;
    for (const [key, locale] of fileSourceLocales) {
      if (locale && isDifferentLanguage(locale, projectQuery.data?.sourceLocale)) {
        wrong.set(key, locale);
      }
    }
    return wrong;
  }, [fileSourceLocales, isProviderProject, projectQuery.data?.sourceLocale]);
  const bilingualUploads = useMemo(() => {
    const uploads = new Map<string, BilingualUploadOption>();
    if (isProviderProject) return uploads;
    for (const [key, summary] of bilingualSummaries) {
      uploads.set(
        key,
        bilingualUploadOption(
          summary,
          projectTargetLocales ?? [],
          !bilingualExcluded.has(key) && !wrongSourceLocales.has(key),
        ),
      );
    }
    return uploads;
  }, [
    bilingualExcluded,
    bilingualSummaries,
    isProviderProject,
    projectTargetLocales,
    wrongSourceLocales,
  ]);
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
        isBranchMissing={isBranchMissing}
        projectTargetLocales={projectTargetLocales}
        projectSourceLocale={projectSourceLocale}
        isProviderProject={isProviderProject}
        selectedFiles={selectedFiles}
        isUploading={uploadFiles.isPending}
        uploadProgress={uploadRun.progress}
        onStopUpload={uploadRun.stop}
        uploadResult={
          uploadFailure.notice ??
          (uploadResult.shown ? (
            <SelectionResultNotice result={uploadResult.shown} onDismiss={uploadResult.clear} />
          ) : null)
        }
        isStoppingUpload={uploadRun.isStopping}
        canUploadSources={canUploadSources}
        onSelectSourcePath={setSelectedSourcePath}
        onSelectBranch={setSelectedBranch}
        onAddSelectedFiles={addSelectedFiles}
        onRemoveSelectedFile={removeSelectedFile}
        offerKeepApprovedTranslations={offerKeepApprovedTranslations}
        keepApprovedTranslations={keepApprovedTranslations}
        onKeepApprovedTranslationsChange={setKeepApprovedTranslations}
        offerDeleteMissingKeys={!isProviderProject}
        deleteMissingKeys={deleteMissingKeys}
        onDeleteMissingKeysChange={setDeleteMissingKeys}
        bilingualUploads={bilingualUploads}
        wrongSourceLocales={wrongSourceLocales}
        isCheckingSelectedFiles={isCheckingSelectedFiles}
        bilingualImportStatus={bilingualImportStatus}
        onBilingualImportStatusChange={setBilingualImportStatus}
        bilingualImportProtections={bilingualImportProtections}
        onBilingualImportProtectionsChange={setBilingualImportProtections}
        canApproveBilingualImports={canApproveImports}
        onBilingualIncludeChange={(file, include) =>
          setBilingualExcluded((current) => {
            const next = new Set(current);
            if (include) next.delete(fileKey(file));
            else next.add(fileKey(file));
            return next;
          })
        }
        onImportTranslations={
          isProviderProject || !canImportTranslations ? undefined : () => setImportDialog({})
        }
        onUploadSelectedFiles={() =>
          uploadFiles.mutate({
            files: selectedFiles,
            keepApproved: offerKeepApprovedTranslations && keepApprovedTranslations,
            deleteMissingKeys: !isProviderProject && deleteMissingKeys,
            translationImports: selectedFiles.flatMap((file) => {
              const upload = bilingualUploads.get(fileKey(file));
              if (!upload?.include) return [];
              // A String Catalog imports once per locale it translates.
              return upload.locales.map(({ locale }) => ({
                file,
                locale,
                status: canApproveImports ? bilingualImportStatus : defaultTranslationImportStatus,
                protections: allowedTranslationImportProtections(
                  bilingualImportProtections,
                  canApproveImports,
                ),
              }));
            }),
          })
        }
        filesTree={() => (
          <>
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
          </>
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
  selectedBranch = null,
  isBranchMissing = false,
  projectTargetLocales: _projectTargetLocales,
  projectSourceLocale = "en",
  isProviderProject: isProviderProjectProp,
  selectedFiles,
  isUploading,
  uploadProgress = null,
  onStopUpload,
  isStoppingUpload = false,
  uploadResult = null,
  canUploadSources = true,
  onSelectSourcePath,
  onSelectBranch,
  onAddSelectedFiles,
  onRemoveSelectedFile,
  offerKeepApprovedTranslations = false,
  keepApprovedTranslations = false,
  onKeepApprovedTranslationsChange,
  offerDeleteMissingKeys = false,
  deleteMissingKeys = false,
  onDeleteMissingKeysChange,
  bilingualUploads,
  wrongSourceLocales,
  isCheckingSelectedFiles = false,
  bilingualImportStatus = defaultTranslationImportStatus,
  onBilingualImportStatusChange,
  bilingualImportProtections = defaultTranslationImportProtections,
  onBilingualImportProtectionsChange,
  canApproveBilingualImports = true,
  onBilingualIncludeChange,
  onImportTranslations,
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
  /** The selected branch does not exist: nothing is listed and nothing can be uploaded. */
  isBranchMissing?: boolean;
  projectTargetLocales?: readonly string[] | null;
  projectSourceLocale?: string;
  isProviderProject?: boolean;
  selectedFiles: File[];
  isUploading: boolean;
  /** Files uploaded so far; null when nothing is uploading. */
  uploadProgress?: { completed: number; failed?: number; total: number } | null;
  /** Ends the upload after the file being sent. The files left stay in the list. */
  onStopUpload?: () => void;
  isStoppingUpload?: boolean;
  /** Why some of the files are still in the list after an upload. */
  uploadResult?: ReactNode;
  /** Whether the person's role may upload source files. */
  canUploadSources?: boolean;
  onSelectSourcePath: (sourcePath: string | null) => void;
  onSelectBranch?: (branch: string | null) => void;
  onAddSelectedFiles: (files: File[]) => void;
  onRemoveSelectedFile: (file: File) => void;
  /** Show the checkbox that keeps approved translations approved for this upload. */
  offerKeepApprovedTranslations?: boolean;
  keepApprovedTranslations?: boolean;
  onKeepApprovedTranslationsChange?: (keep: boolean) => void;
  /** Native projects: offer deleting the keys an upload no longer has. */
  offerDeleteMissingKeys?: boolean;
  deleteMissingKeys?: boolean;
  onDeleteMissingKeysChange?: (remove: boolean) => void;
  /** Bilingual XLIFF files among the selection, keyed by `fileKey`. */
  bilingualUploads?: ReadonlyMap<string, BilingualUploadOption>;
  /**
   * The source locale of each selected file whose source language is not the project's, keyed by
   * `fileKey`. Its text is not source text here, so it blocks the upload.
   */
  wrongSourceLocales?: ReadonlyMap<string, string>;
  /** The selected files' source languages are still being read; upload waits for them. */
  isCheckingSelectedFiles?: boolean;
  bilingualImportStatus?: TranslationImportStatus;
  onBilingualImportStatusChange?: (status: TranslationImportStatus) => void;
  bilingualImportProtections?: TranslationImportProtections;
  onBilingualImportProtectionsChange?: (protections: TranslationImportProtections) => void;
  canApproveBilingualImports?: boolean;
  onBilingualIncludeChange?: (file: File, include: boolean) => void;
  /** Opens the import translations dialog; the toolbar button hides without it. */
  onImportTranslations?: () => void;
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
  const projectTakesFiles = projectCapabilities.canUploadFiles;
  const canUploadFiles = projectTakesFiles && canUploadSources;
  const hasWrongSourceLocale = selectedFiles.some((file) => wrongSourceLocales?.has(fileKey(file)));

  if (isBranchMissing) {
    return (
      <ProjectPageShell>
        <ProjectSectionHeader section={intl.formatMessage(messages.sectionTitle)} />
        <Empty frame="dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <GitBranchIcon />
            </EmptyMedia>
            <EmptyTitle>
              <FormattedMessage {...messages.branchNotFoundTitle} />
            </EmptyTitle>
            <EmptyDescription>
              <FormattedMessage
                {...messages.branchNotFoundDescription}
                values={{ branch: selectedBranch }}
              />
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onSelectBranch?.(DEFAULT_PROJECT_BRANCH_NAME)}
            >
              <FormattedMessage
                {...messages.viewDefaultBranch}
                values={{ branch: DEFAULT_PROJECT_BRANCH_NAME }}
              />
            </Button>
          </EmptyContent>
        </Empty>
      </ProjectPageShell>
    );
  }

  return (
    <ProjectPageShell>
      <ProjectSectionHeader
        section={intl.formatMessage(messages.sectionTitle)}
        actions={
          projectTakesFiles ? (
            <div className="flex w-full flex-col gap-2 sm:w-fit sm:flex-row">
              {onImportTranslations && !isProviderProject ? (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onImportTranslations}
                  disabled={isUploading}
                  width="full-on-mobile"
                >
                  <TranslateIcon />
                  <FormattedMessage {...messages.importTranslations} />
                </Button>
              ) : null}
              {canUploadFiles ? (
                <Button
                  type="button"
                  onClick={() => inputRef.current?.click()}
                  disabled={isUploading}
                  width="full-on-mobile"
                >
                  <UploadSimpleIcon />
                  <FormattedMessage {...messages.addFiles} />
                </Button>
              ) : null}
            </div>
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
          tabIndex={-1}
          aria-hidden
          onChange={(event) => {
            const nextFiles = Array.from(event.target.files ?? []);
            onAddSelectedFiles(nextFiles);
            event.currentTarget.value = "";
          }}
        />
      ) : null}

      {canUploadFiles && selectedFiles.length > 0 ? (
        <Box
          tagName="section"
          borderRadius="medium"
          border="standard"
          background="muted"
          padding="2u"
        >
          <Row spacing="1.5u" alignY="center" alignX="spaceBetween" collapseBelow="small">
            <Rows spacing="0.5u">
              <ProjectSectionTitle>
                <FormattedMessage {...messages.readyToUpload} />
              </ProjectSectionTitle>
              <TypographyP size="small" tone="subtle">
                <FormattedMessage
                  {...messages.filesSelected}
                  values={{ count: selectedFiles.length, max: MAX_UPLOAD_FILES }}
                />
              </TypographyP>
            </Rows>
            <Button
              type="button"
              pending={isUploading}
              pendingLabel={<FormattedMessage {...messages.uploading} />}
              disabled={isCheckingSelectedFiles || hasWrongSourceLocale}
              onClick={onUploadSelectedFiles}
              width="full-on-mobile"
            >
              <UploadSimpleIcon data-icon="inline-start" />
              <FormattedMessage {...messages.upload} />
            </Button>
          </Row>
          {uploadProgress && uploadProgress.total > 1 ? (
            <Box paddingTop="1.5u">
              <OperationProgress
                label={<FormattedMessage {...messages.uploadProgress} />}
                {...uploadProgress}
                onStop={onStopUpload}
                isStopping={isStoppingUpload}
              />
            </Box>
          ) : null}
          {uploadResult ? <Box paddingTop="1.5u">{uploadResult}</Box> : null}
          {offerKeepApprovedTranslations ? (
            <Box display="flex" alignY="start" spacing="1u" paddingTop="1.5u">
              <Checkbox
                id="keep-approved-translations"
                aria-describedby="keep-approved-translations-help"
                align="text"
                checked={keepApprovedTranslations}
                disabled={isUploading}
                onCheckedChange={(checked) => onKeepApprovedTranslationsChange?.(checked === true)}
              />
              <Box minWidth="0">
                <label htmlFor="keep-approved-translations" className="text-sm font-medium">
                  <FormattedMessage {...messages.keepApprovedTranslations} />
                </label>
                <TypographyP id="keep-approved-translations-help" size="small" tone="subtle">
                  <FormattedMessage {...messages.keepApprovedTranslationsHelp} />
                </TypographyP>
              </Box>
            </Box>
          ) : null}
          {offerDeleteMissingKeys ? (
            <Box display="flex" alignY="start" spacing="1u" paddingTop="1.5u">
              <Checkbox
                id="delete-missing-keys"
                aria-describedby="delete-missing-keys-help"
                align="text"
                checked={deleteMissingKeys}
                disabled={isUploading}
                onCheckedChange={(checked) => onDeleteMissingKeysChange?.(checked === true)}
              />
              <Box minWidth="0">
                <label htmlFor="delete-missing-keys" className="text-sm font-medium">
                  <FormattedMessage {...messages.deleteMissingKeys} />
                </label>
                <TypographyP id="delete-missing-keys-help" size="small" tone="subtle">
                  <FormattedMessage {...messages.deleteMissingKeysHelp} />
                </TypographyP>
              </Box>
            </Box>
          ) : null}
          <Box paddingTop="1.5u">
            <List variant="divided" density="compact" frame="card">
              {selectedFiles.map((file) => {
                const bilingual = bilingualUploads?.get(fileKey(file));
                const wrongSourceLocale = wrongSourceLocales?.get(fileKey(file));
                return (
                  <ListItem key={fileKey(file)}>
                    <FileRow
                      file={file}
                      path={sourcePathForFile(file)}
                      frame="none"
                      disabled={isUploading}
                      onRemove={() => onRemoveSelectedFile(file)}
                      detail={
                        <Row
                          spacing="1u"
                          spacingY="0.5u"
                          alignY="center"
                          wrap="wrap"
                          constrainChildren={false}
                        >
                          {fileKindAndSize(intl, file)}
                          {bilingual ? (
                            <Badge intent="info" appearance="muted">
                              <ArrowsLeftRightIcon className="size-3" aria-hidden="true" />
                              {bilingual.summary.format === "xcstrings" ? (
                                <FormattedMessage
                                  {...messages.catalogBadge}
                                  values={{
                                    source: languageOrUnknown(bilingual.summary.sourceLocale),
                                    count: bilingual.summary.targets.filter(
                                      (target) => target.translatedUnits > 0,
                                    ).length,
                                  }}
                                />
                              ) : (
                                <FormattedMessage
                                  {...messages.bilingualBadge}
                                  values={{
                                    source: languageOrUnknown(bilingual.summary.sourceLocale),
                                    target: languageOrUnknown(bilingual.summary.targets[0]?.locale),
                                  }}
                                />
                              )}
                            </Badge>
                          ) : null}
                        </Row>
                      }
                    />
                    {wrongSourceLocale ? (
                      <Box
                        tagName="p"
                        display="flex"
                        alignY="start"
                        spacing="1u"
                        textSize="xsmall"
                        textTone="critical"
                        paddingTop="1u"
                      >
                        <WarningIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        <FormattedMessage
                          {...messages.bilingualWrongSource}
                          values={{
                            fileLocale: <Language locale={wrongSourceLocale} show="code" />,
                            projectLocale: <Language locale={projectSourceLocale} show="code" />,
                          }}
                        />
                      </Box>
                    ) : bilingual ? (
                      <BilingualUploadControl
                        file={file}
                        option={bilingual}
                        disabled={isUploading}
                        onIncludeChange={(include) => onBilingualIncludeChange?.(file, include)}
                      />
                    ) : null}
                  </ListItem>
                );
              })}
            </List>
          </Box>
          {bilingualUploads && [...bilingualUploads.values()].some((option) => option.include) ? (
            <Box paddingTop="1.5u">
              <TranslationImportOptions
                status={bilingualImportStatus}
                onStatusChange={(status) => onBilingualImportStatusChange?.(status)}
                protections={bilingualImportProtections}
                onProtectionsChange={(protections) =>
                  onBilingualImportProtectionsChange?.(protections)
                }
                disabled={isUploading}
                canApprove={canApproveBilingualImports}
              />
            </Box>
          ) : null}
        </Box>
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
        {filesTree ? (
          <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
            {filesTree(selectedFile)}
          </Box>
        ) : (
          <>
            <Box
              tagName="header"
              display="flex"
              flexSize="fixed"
              alignY="center"
              alignX="spaceBetween"
              spacing="1.5u"
              border="bottom"
              paddingX="2u"
              paddingY="1.5u"
            >
              <Rows spacing="0.25u">
                <ProjectSectionTitle>
                  <FormattedMessage {...messages.projectFilesTitle} />
                </ProjectSectionTitle>
                <TypographyP size="small" tone="subtle">
                  {isFilesLoading ? (
                    <FormattedMessage {...messages.loading} />
                  ) : filesError ? (
                    <FormattedMessage {...messages.couldNotLoad} />
                  ) : (
                    <FormattedMessage {...messages.fileCount} values={{ count: files.length }} />
                  )}
                </TypographyP>
              </Rows>
              {isFilesFetching && !isFilesLoading ? <Spinner /> : null}
            </Box>

            <Box display="flex" minHeight="0" flexSize="grow" flexDirection="column">
              {isFilesLoading ? (
                <Box padding="2u">
                  <TypographyP size="small" tone="subtle">
                    <FormattedMessage {...messages.loadingFiles} />
                  </TypographyP>
                </Box>
              ) : filesError ? (
                <Box padding="2u">{renderError({ organizationSlug, error: filesError })}</Box>
              ) : files.length === 0 ? (
                <ProjectFilesEmpty
                  isProviderProject={isProviderProject}
                  canUpload={canUploadFiles}
                />
              ) : (
                <Box minHeight="0" flexSize="grow" padding="1u">
                  {renderFilesTree({
                    files,
                    selectedSourcePath,
                    onSelectFile: onSelectSourcePath,
                  })}
                </Box>
              )}
            </Box>
          </>
        )}
      </Box>
    </ProjectPageShell>
  );
}

function BilingualUploadControl({
  file,
  option,
  disabled,
  onIncludeChange,
}: {
  file: File;
  option: BilingualUploadOption;
  disabled: boolean;
  onIncludeChange: (include: boolean) => void;
}) {
  const intl = useIntl();
  const checkboxId = `bilingual-import-${fileKey(file)}`;
  const helpId = `${checkboxId}-help`;
  const skipped =
    option.skippedLocales.length > 0
      ? intl.formatList(option.skippedLocales, { type: "conjunction" })
      : null;

  if (option.locales.length === 0) {
    return (
      <Box
        tagName="p"
        display="flex"
        alignY="start"
        spacing="1u"
        textSize="xsmall"
        textTone="warn"
        paddingTop="1u"
      >
        <WarningIcon className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        {skipped ? (
          <FormattedMessage
            {...messages.bilingualLocaleMissing}
            values={{ locale: skipped, count: option.skippedLocales.length }}
          />
        ) : (
          <FormattedMessage {...messages.bilingualLocaleUnknown} />
        )}
      </Box>
    );
  }

  const [firstLocale] = option.locales;
  const isCatalog = option.summary.format === "xcstrings";
  return (
    <Box display="flex" alignY="start" spacing="1u" paddingTop="1u">
      <Checkbox
        id={checkboxId}
        aria-describedby={helpId}
        align="text"
        checked={option.include}
        disabled={disabled}
        onCheckedChange={(checked) => onIncludeChange(checked === true)}
      />
      <Box minWidth="0">
        <label htmlFor={checkboxId} className="text-sm font-medium">
          {option.locales.length === 1 && firstLocale ? (
            <FormattedMessage
              {...messages.bilingualAlsoImport}
              values={{ locale: <Language locale={firstLocale.locale} show="code" /> }}
            />
          ) : (
            <FormattedMessage
              {...messages.catalogAlsoImport}
              values={{
                count: option.locales.length,
                locales: <LanguageList locales={option.locales.map((entry) => entry.locale)} />,
              }}
            />
          )}
        </label>
        <TypographyP id={helpId} size="small" tone="subtle">
          {isCatalog ? (
            <FormattedMessage
              {...messages.catalogAlsoImportHelp}
              values={{
                details: intl.formatList(
                  option.locales.map((entry) =>
                    intl.formatMessage(messages.catalogLocaleProgress, {
                      locale: entry.locale,
                      translated: entry.translatedUnits,
                      total: option.summary.totalUnits,
                    }),
                  ),
                  { type: "unit" },
                ),
              }}
            />
          ) : (
            <FormattedMessage
              {...messages.bilingualAlsoImportHelp}
              values={{
                translated: firstLocale?.translatedUnits ?? 0,
                total: option.summary.totalUnits,
              }}
            />
          )}
          {skipped ? (
            <>
              {" "}
              <FormattedMessage
                {...messages.bilingualLocalesSkipped}
                values={{ locales: skipped, count: option.skippedLocales.length }}
              />
            </>
          ) : null}
        </TypographyP>
      </Box>
    </Box>
  );
}
