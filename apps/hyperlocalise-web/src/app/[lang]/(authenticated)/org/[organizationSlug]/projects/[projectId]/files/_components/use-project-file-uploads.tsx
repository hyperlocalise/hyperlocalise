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
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import {
  useFollowUpload,
  type UploadFollower,
} from "@/components/app-shell/uploads/followed-uploads";
import { failureReason, useFailureNotice } from "@/components/ui/failure-notice";
import { SelectionResultNotice, useSelectionResult } from "@/components/ui/selection-result";
import { useBulkRun } from "@/hooks/use-bulk-run";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  inspectBilingualFile,
  isDifferentLanguage,
  readFileSourceLocale,
  type BilingualFileSummary,
} from "@/lib/projects/files/bilingual-file-inspection";
import { uploadProjectFile } from "@/lib/projects/files/project-upload-client";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { startTranslationImport } from "@/lib/projects/files/translation-import-client";
import { importTranslationsDialogMessages } from "@/packages/files/importing-translations/import-translations-dialog.messages";
import { allowedTranslationImportProtections } from "@/packages/files/importing-translations/translation-import-options";
import type { StartedTranslationImport } from "@/packages/files/importing-translations/translation-import-results";
import type { FilesToUpload } from "@/packages/files/uploading-files/files-to-upload";
import { fileProgress, type FileSending } from "@/packages/files/uploading-files/file-sending";
import {
  fileKey,
  filesOverLimit,
  MAX_PICKED_FILES,
  sourcePathForFile,
} from "@/packages/files/uploading-files/picked-files";
import {
  translatedUpload,
  type TranslatedUpload,
} from "@/packages/files/uploading-files/translated-upload";

import { useProjectFilesPageStore } from "../store/project-files-store-context";
import { projectFilesPageContentMessages as messages } from "./project-files-page-content.messages";
import { projectFilesQueryKey } from "./project-files-tree-panel";
import {
  translationAsSourceReceiptsQueryKey,
  translationAsSourceSendsQueryKey,
} from "./translation-as-source-sent-mark";

/** The files picked on the Files page: reads them, uploads them, and starts their imports. */
export function useProjectFileUploads({
  isProviderProject,
  projectName,
  branch,
  sourceLocale,
  targetLocales,
  isProjectLoading,
  canApproveImports,
  onUploaded,
  onImportsStarted,
}: {
  isProviderProject: boolean;
  projectName?: string;
  branch: string | null;
  /** Undefined until the project is loaded. */
  sourceLocale: string | null | undefined;
  targetLocales: readonly string[] | null | undefined;
  isProjectLoading: boolean;
  canApproveImports: boolean;
  /** Which files uploaded, and what to say about it if that was all of them. */
  onUploaded: (sourcePaths: string[], label: string | null) => void;
  onImportsStarted: (imports: readonly StartedTranslationImport[]) => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const pageStore = useProjectFilesPageStore();
  const { organizationSlug, projectId, selectedFiles } = pageStore;

  const { client: goSvcClient } = useGoSvcClient();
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
        queryKey: projectFilesQueryKey(organizationSlug, projectId, undefined, branch),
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

  const uploadResult = useSelectionResult();
  const uploadFailure = useFailureNotice();
  const uploadRun = useBulkRun<"upload">();
  const [sending, setSending] = useState<ReadonlyMap<string, FileSending>>(() => new Map());
  const followUpload = useFollowUpload();
  const follower = useRef<UploadFollower | null>(null);
  const showSending = (file: File, next: FileSending) => {
    setSending((current) => new Map(current).set(fileKey(file), next));
    follower.current?.update(
      fileKey(file),
      fileProgress(file, next, true),
      next.state === "failed" ? next.reason : null,
    );
  };
  // Each file shows its own reason in the list. Without the list, the failure has to say it.
  const isListShown = useRef(false);
  useEffect(() => {
    isListShown.current = true;
    return () => {
      isListShown.current = false;
    };
  }, []);
  const uploadFiles = useMutation({
    onMutate: () => {
      uploadResult.clear();
      uploadFailure.clear();
      setSending(new Map());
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
      follower.current = followUpload(
        {
          page: "files",
          href: `/org/${organizationSlug}/projects/${projectId}/files${branch ? `?${new URLSearchParams({ branch })}` : ""}`,
          projectName,
        },
        files.map((file) => ({
          key: fileKey(file),
          name: sourcePathForFile(file),
          size: file.size,
        })),
      );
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
            onSent: (sent, total) =>
              showSending(file, sent < total ? { state: "sending", sent } : { state: "finishing" }),
          });
          showSending(file, { state: "finishing" });
          await goSvcClient.project.uploadFile(organizationSlug, projectId, {
            uploadId,
            sourcePath: sourcePathForFile(file),
            branch: isProviderProject ? null : branch,
            keepApproved,
            deleteMissingKeys,
            workflowRunId: uploadBatchId,
            uploadSurface: "files_page",
          });
        } catch (error) {
          const reason = goSvcErrorMessage(error, fallbackMessage);
          showSending(file, {
            state: "failed",
            reason: failureReason(reason, fallbackMessage),
          });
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
            branch: isProviderProject ? null : branch,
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
          showSending(file, { state: "sending", sent: 0 });
          await uploadSource(file);
          showSending(file, { state: "uploaded" });
          // The import waits for the source to be read, so it can start right away.
          for (const translationImport of translationImports) {
            if (translationImport.file === file) await startImport(translationImport);
          }
        },
      });
      return { result, started };
    },
    onSettled: () => follower.current?.end(),
    onSuccess: async ({ result, started }) => {
      // The checks stay until the files are in the project's list below.
      await refreshUploadedFiles();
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
        onImportsStarted(started);
      }
      const succeeded = result.succeeded.length;
      const failed = result.failed.length;
      const uploaded = intl.formatMessage(messages.uploadSuccess, { count: succeeded });
      const allUploaded = failed + result.skipped.length === 0;
      if (succeeded > 0) {
        onUploaded(result.succeeded.map(sourcePathForFile), allUploaded ? uploaded : null);
      }
      if (allUploaded) return;
      const reason =
        result.firstError instanceof Error
          ? result.firstError.message
          : intl.formatMessage(messages.uploadFailed);
      if (succeeded === 0 && result.skipped.length === 0) {
        uploadFailure.show(
          intl.formatMessage(messages.uploadNone, { count: failed }),
          isListShown.current ? undefined : reason,
        );
        return;
      }
      uploadResult.show({
        title: succeeded > 0 ? uploaded : undefined,
        reasons: [
          ...(failed > 0
            ? [
                intl.formatMessage(messages.uploadNone, { count: failed }),
                ...(isListShown.current ? [] : [reason]),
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
  const { clear: clearUploadFailure, show: showUploadFailure } = uploadFailure;
  const addSelectedFiles = useCallback(
    (nextFiles: File[]) => {
      clearUploadResult();
      clearUploadFailure();
      const leftOut = filesOverLimit(pageStore.selectedFiles, nextFiles).map(sourcePathForFile);
      pageStore.addSelectedFiles(nextFiles);
      if (leftOut.length === 0) return;
      // Room for the names of a few. A folder can hold thousands.
      const named = leftOut.length > 4 ? leftOut.slice(0, 3) : leftOut;
      const more = leftOut.length - named.length;
      showUploadFailure(
        intl.formatMessage(messages.uploadLimit, { count: leftOut.length }),
        intl.formatMessage(messages.uploadLimitHelp, {
          max: MAX_PICKED_FILES,
          names: intl.formatList([
            ...named,
            ...(more > 0 ? [intl.formatMessage(messages.uploadLimitMore, { count: more })] : []),
          ]),
        }),
      );
    },
    [clearUploadFailure, clearUploadResult, intl, pageStore, showUploadFailure],
  );

  // A provider project's files belong to its TMS, which knows their languages.
  const isCheckingSelectedFiles =
    !isProviderProject &&
    (isProjectLoading || selectedFiles.some((file) => !fileSourceLocales.has(fileKey(file))));
  const wrongSourceLocales = useMemo(() => {
    const wrong = new Map<string, string>();
    if (isProviderProject) return wrong;
    for (const [key, locale] of fileSourceLocales) {
      if (locale && isDifferentLanguage(locale, sourceLocale)) {
        wrong.set(key, locale);
      }
    }
    return wrong;
  }, [fileSourceLocales, isProviderProject, sourceLocale]);
  const bilingualUploads = useMemo(() => {
    const uploads = new Map<string, TranslatedUpload>();
    if (isProviderProject) return uploads;
    for (const [key, summary] of bilingualSummaries) {
      uploads.set(
        key,
        translatedUpload(
          summary,
          targetLocales ?? [],
          !bilingualExcluded.has(key) && !wrongSourceLocales.has(key),
        ),
      );
    }
    return uploads;
  }, [bilingualExcluded, bilingualSummaries, isProviderProject, targetLocales, wrongSourceLocales]);

  const uploadSelectedFiles = () =>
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
    });

  const filesToUpload: ComponentProps<typeof FilesToUpload> = {
    files: selectedFiles,
    projectSourceLocale: sourceLocale ?? "en",
    wrongSourceLocales,
    checking: isCheckingSelectedFiles,
    keepApproved: offerKeepApprovedTranslations
      ? { checked: keepApprovedTranslations, onCheckedChange: setKeepApprovedTranslations }
      : undefined,
    deleteMissingKeys: isProviderProject
      ? undefined
      : { checked: deleteMissingKeys, onCheckedChange: setDeleteMissingKeys },
    translations: {
      uploads: bilingualUploads,
      onIncludeChange: (file, include) =>
        setBilingualExcluded((current) => {
          const next = new Set(current);
          if (include) next.delete(fileKey(file));
          else next.add(fileKey(file));
          return next;
        }),
      status: bilingualImportStatus,
      onStatusChange: setBilingualImportStatus,
      protections: bilingualImportProtections,
      onProtectionsChange: setBilingualImportProtections,
      canApprove: canApproveImports,
    },
    uploading: uploadFiles.isPending,
    progress: uploadRun.progress,
    sending,
    stopping: uploadRun.isStopping,
    onStop: uploadRun.stop,
    result:
      uploadFailure.notice ??
      (uploadResult.shown ? (
        <SelectionResultNotice result={uploadResult.shown} onDismiss={uploadResult.clear} />
      ) : null),
    onRemoveFile: (file) => {
      pageStore.removeSelectedFile(file);
      // Picked again, it starts without the old reason.
      setSending((current) => {
        const next = new Map(current);
        next.delete(fileKey(file));
        return next;
      });
    },
    onUpload: uploadSelectedFiles,
  };

  return { addFiles: addSelectedFiles, filesToUpload };
}
