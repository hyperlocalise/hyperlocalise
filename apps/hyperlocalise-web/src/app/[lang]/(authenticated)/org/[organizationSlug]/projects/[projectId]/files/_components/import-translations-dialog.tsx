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
"use client";

import { useEffect, useRef, useState } from "react";
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useQueryClient } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { useBulkRun } from "@/hooks/use-bulk-run";
import { useFileProgress } from "@/hooks/use-file-progress";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  inspectTranslationFile,
  isTranslationFileCompatible,
  matchProjectLocale,
  matchProjectLocaleInPath,
  matchSourcePathForTranslationFile,
} from "@/lib/projects/files/bilingual-file-inspection";
import { startTranslationImport } from "@/lib/projects/files/translation-import-client";
import { buildProjectSourceFileContentEditorHref } from "@/lib/projects/project-file-content-editor-routing";
import { getSupportedFileTranslationAccept } from "@/lib/translation/file-formats";
import {
  ImportTranslationsDialog as ImportDialog,
  type ReadTranslationFile,
  type TranslationImport,
} from "@/packages/files/importing-translations/import-translations-dialog";
import { importTranslationsDialogMessages as messages } from "@/packages/files/importing-translations/import-translations-dialog.messages";
import {
  translationImportsPhase,
  type StartedTranslationImport,
} from "@/packages/files/importing-translations/translation-import-results";

import { translationAsSourceSendsQueryKey } from "./translation-as-source-sent-mark";
import {
  useTranslationImportResults,
  watchTranslationImportsInBackground,
} from "./translation-imports";

// Translated Office files may come back in either workbook format.
const FILE_ACCEPT = [getSupportedFileTranslationAccept(), ".docx", ".xlsx", ".xls", ".pptx"].join(
  ",",
);

type ImportTranslationsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  /** Workspace source files a translated file can belong to. */
  sourcePaths: readonly string[];
  /** Source file the dialog was opened from; every added file defaults to it. */
  initialSourcePath?: string | null;
  targetLocales: readonly string[];
  /** Project source locale, which source file names may carry (`messages.en.json`). */
  sourceLocale?: string | null;
  branch?: string | null;
  /** Imports already started elsewhere (an upload); the dialog opens on their results. */
  initialImports?: readonly StartedTranslationImport[];
  /** Whether the person may approve on import. Otherwise rows always wait for review. */
  canApprove?: boolean;
};

export function ImportTranslationsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePaths,
  initialSourcePath = null,
  targetLocales,
  sourceLocale = null,
  branch,
  initialImports,
  canApprove = true,
}: ImportTranslationsDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();
  const [imports, setImports] = useState<readonly StartedTranslationImport[]>([]);
  const startRun = useBulkRun<"start">();
  const sending = useFileProgress<string>();
  const finishedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setImports(initialImports ?? []);
    finishedRef.current = false;
  }, [open, initialImports]);

  const results = useTranslationImportResults({
    organizationSlug,
    projectId,
    imports,
  });
  const phase = translationImportsPhase(results);
  const showResults = imports.length > 0;

  const refreshFiles = () => {
    void queryClient.invalidateQueries({
      queryKey: ["project-files", organizationSlug, projectId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["project-file-detail", organizationSlug, projectId],
    });
    void queryClient.invalidateQueries({
      queryKey: ["project-file-progress", organizationSlug, projectId],
    });
    // Imported translations can change a sent file's mark.
    void queryClient.invalidateQueries({
      queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
    });
  };

  useEffect(() => {
    if (!showResults || phase === "working" || finishedRef.current) return;
    finishedRef.current = true;
    refreshFiles();
    // refreshFiles only reads stable values; run once per finish.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, showResults]);

  const closeDialog = () => {
    if (showResults && phase === "working") {
      const unfinished = results.filter(
        ({ startError, state }) =>
          !startError && state?.status !== "imported" && state?.status !== "failed",
      );
      watchTranslationImportsInBackground({
        client: goSvcClient,
        organizationSlug,
        projectId,
        imports: unfinished,
        intl,
        onFinished: refreshFiles,
      });
    }
    onOpenChange(false);
  };

  const readFile = async (file: File, path: string): Promise<ReadTranslationFile[]> => {
    const summary = await inspectTranslationFile(file).catch(() => null);
    // A catalog lists locales it barely started; only those with text are offered.
    const targets = (summary?.targets ?? []).filter(
      (target) => summary?.format === "xliff" || target.translatedUnits > 0,
    );
    const matched: Array<{ locale: string; fileLocale: string | null; translatedUnits: number }> =
      [];
    for (const target of targets) {
      const locale = matchProjectLocale(target.locale, targetLocales);
      if (locale && !matched.some((entry) => entry.locale === locale)) {
        matched.push({
          locale,
          fileLocale: target.locale,
          translatedUnits: target.translatedUnits,
        });
      }
    }
    const fileLocales = targets.flatMap((target) => (target.locale ? [target.locale] : []));
    // JSON and most other formats name no locale inside, so their name and folder are all there is.
    const pathLocale =
      fileLocales.length === 0 ? matchProjectLocaleInPath(path, targetLocales) : null;
    const base = {
      sourcePath:
        initialSourcePath ??
        matchSourcePathForTranslationFile(file.name, sourcePaths, {
          locale: matched[0]?.fileLocale ?? fileLocales[0] ?? pathLocale,
          sourceLocale,
        }),
      countedIn: summary?.format === "xcstrings" ? ("strings" as const) : ("units" as const),
      totalUnits: summary?.totalUnits ?? null,
    };

    if (matched.length > 0) {
      return matched.map((entry) => ({
        ...base,
        locale: entry.locale,
        fileLocales,
        translatedUnits: entry.translatedUnits,
      }));
    }
    // A folder can hold the source file too, so only a file that came alone takes the one language.
    const loneLocale =
      fileLocales.length === 0 && path === file.name && targetLocales.length === 1
        ? targetLocales[0]
        : null;
    return [
      {
        ...base,
        locale: pathLocale ?? loneLocale ?? null,
        fileLocales,
        translatedUnits: targets[0]?.translatedUnits ?? null,
      },
    ];
  };

  const startImports = async ({ files, status, protections }: TranslationImport) => {
    sending.clear();
    const started = new Map<string, StartedTranslationImport>();
    const result = await startRun.run("start", {
      items: files,
      run: async ([{ file, ...target }]) => {
        try {
          const { id } = await sending.track(target.key, (onSent) =>
            startTranslationImport(goSvcClient, {
              organizationSlug,
              projectId,
              file,
              sourcePath: target.sourcePath,
              locale: target.locale,
              status,
              protections,
              branch,
              fallbackMessage: intl.formatMessage(messages.importFailed),
              onSent,
            }),
          );
          started.set(target.key, { ...target, importId: id, startError: null });
        } catch (error) {
          started.set(target.key, {
            ...target,
            importId: null,
            startError:
              error instanceof Error && error.message
                ? error.message
                : intl.formatMessage(messages.importFailed),
          });
          throw error;
        }
      },
    });
    for (const { file: _file, ...target } of result.skipped) {
      started.set(target.key, {
        ...target,
        importId: null,
        startError: intl.formatMessage(messages.importStopped),
      });
    }
    setImports([...started.values()]);
  };

  return (
    <ImportDialog
      open={open}
      onOpenChange={(next) => (next ? onOpenChange(true) : closeDialog())}
      sourcePaths={sourcePaths}
      targetLocales={targetLocales}
      accept={FILE_ACCEPT}
      readFile={readFile}
      canBelongTo={isTranslationFileCompatible}
      canApprove={canApprove}
      starting={
        startRun.isRunning
          ? {
              ...startRun.progress,
              onStop: startRun.stop,
              isStopping: startRun.isStopping,
            }
          : null
      }
      sending={sending.progress}
      onImport={(chosen) => void startImports(chosen)}
      results={results}
      renderEditorLink={({ sourcePath, locale }) => (
        <OrgNavLink
          href={buildProjectSourceFileContentEditorHref(
            organizationSlug,
            projectId,
            sourcePath,
            locale,
            branch ?? null,
          )}
          onClick={() => onOpenChange(false)}
        />
      )}
    />
  );
}
