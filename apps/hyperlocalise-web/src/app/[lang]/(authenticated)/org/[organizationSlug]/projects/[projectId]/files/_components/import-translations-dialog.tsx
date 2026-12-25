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

import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowElbowDownRightIcon, GlobeIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { FileDropArea, FileRow, filePathInFolder } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageList } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import { useBulkRun } from "@/hooks/use-bulk-run";
import {
  inspectTranslationFile,
  isTranslationFileCompatible,
  matchProjectLocale,
  matchProjectLocaleInPath,
  matchSourcePathForTranslationFile,
  type BilingualFileFormat,
} from "@/lib/projects/files/bilingual-file-inspection";
import {
  allowedTranslationImportProtections,
  TranslationImportOptions,
} from "@/packages/projects/importing-translations/translation-import-options";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { startTranslationImport } from "@/lib/projects/files/translation-import-client";
import { getSupportedFileTranslationAccept } from "@/lib/translation/file-formats";

import { importTranslationsDialogMessages as messages } from "./import-translations-dialog.messages";
import { translationAsSourceSendsQueryKey } from "./translation-as-source-sent-mark";
import {
  TranslationImportResults,
  TranslationImportsTitleIcon,
  useTranslationImportRows,
  watchTranslationImportsInBackground,
  type StartedTranslationImport,
} from "./translation-import-results";

// Translated Office files may come back in either workbook format.
const FILE_ACCEPT = [getSupportedFileTranslationAccept(), ".docx", ".xlsx", ".xls", ".pptx"].join(
  ",",
);
const MAX_IMPORT_FILES = 20;

/** One import to start: a file and a locale. A String Catalog gives one row per locale. */
type ImportFileRow = {
  key: string;
  /** Identifies the picked file, shared by a String Catalog's rows. */
  fileKey: string;
  file: File;
  /** The file's path in the folder it came with, else its name. */
  path: string;
  sourcePath: string | null;
  locale: string | null;
  /** The locales the file names, as written. */
  fileLocales: readonly string[];
  format: BilingualFileFormat | null;
  translatedUnits: number | null;
  totalUnits: number | null;
};

function rowFormatMismatch(row: ImportFileRow) {
  return (
    Boolean(row.sourcePath) && !isTranslationFileCompatible(row.file.name, row.sourcePath ?? "")
  );
}

function rowNeedsChoice(row: ImportFileRow) {
  return !row.sourcePath || !row.locale || rowFormatMismatch(row);
}

function extensionLabel(path: string) {
  const dot = path.lastIndexOf(".");
  return dot === -1 ? basename(path) : path.slice(dot);
}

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

function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

function rowKey(file: File) {
  return `${filePathInFolder(file)}:${file.size}:${file.lastModified}`;
}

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
  const [rows, setRows] = useState<ImportFileRow[]>([]);
  const [status, setStatus] = useState<TranslationImportStatus>(defaultTranslationImportStatus);
  const [protections, setProtections] = useState<TranslationImportProtections>(
    defaultTranslationImportProtections,
  );
  const [imports, setImports] = useState<readonly StartedTranslationImport[]>([]);
  const startRun = useBulkRun<"start">();
  const isStarting = startRun.isRunning;
  const finishedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setStatus(defaultTranslationImportStatus);
    setProtections(defaultTranslationImportProtections);
    setImports(initialImports ?? []);
    finishedRef.current = false;
  }, [open, initialImports]);

  const { rows: importRows, phase } = useTranslationImportRows({
    organizationSlug,
    projectId,
    imports,
  });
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
      const unfinished = importRows
        .filter((row) => !row.started.startError && row.record?.state.status !== "imported")
        .filter((row) => row.record?.state.status !== "failed")
        .map((row) => row.started);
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

  const rowsForFile = async (file: File): Promise<ImportFileRow[]> => {
    const fileKey = rowKey(file);
    const path = filePathInFolder(file);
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
      fileKey,
      file,
      path,
      sourcePath:
        initialSourcePath ??
        matchSourcePathForTranslationFile(file.name, sourcePaths, {
          locale: matched[0]?.fileLocale ?? fileLocales[0] ?? pathLocale,
          sourceLocale,
        }),
      format: summary?.format ?? null,
      totalUnits: summary?.totalUnits ?? null,
    };

    if (matched.length > 0) {
      return matched.map((entry) => ({
        ...base,
        key: `${fileKey}:${entry.locale}`,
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
        key: fileKey,
        locale: pathLocale ?? loneLocale ?? null,
        fileLocales,
        translatedUnits: targets[0]?.translatedUnits ?? null,
      },
    ];
  };

  const addFiles = async (files: readonly File[]) => {
    const existing = new Set(rows.map((row) => row.fileKey));
    const fresh = files
      .filter((file) => !existing.has(rowKey(file)))
      .slice(0, Math.max(0, MAX_IMPORT_FILES - rows.length));
    const added = (await Promise.all(fresh.map(rowsForFile))).flat();
    setRows((current) => [...current, ...added]);
  };

  const updateRow = (key: string, patch: Partial<ImportFileRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const startImports = async () => {
    const started = new Map<string, StartedTranslationImport>();
    const result = await startRun.run("start", {
      items: rows,
      run: async ([row]) => {
        const target = {
          key: row.key,
          sourcePath: row.sourcePath as string,
          locale: row.locale as string,
        };
        try {
          const { id } = await startTranslationImport(goSvcClient, {
            organizationSlug,
            projectId,
            file: row.file,
            sourcePath: target.sourcePath,
            locale: target.locale,
            status: canApprove ? status : defaultTranslationImportStatus,
            protections: allowedTranslationImportProtections(protections, canApprove),
            branch,
            fallbackMessage: intl.formatMessage(messages.importFailed),
          });
          started.set(row.key, { ...target, importId: id, startError: null });
        } catch (error) {
          started.set(row.key, {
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
    for (const row of result.skipped) {
      started.set(row.key, {
        key: row.key,
        sourcePath: row.sourcePath as string,
        locale: row.locale as string,
        importId: null,
        startError: intl.formatMessage(messages.importStopped),
      });
    }
    setImports([...started.values()]);
  };

  const blockedBecause =
    targetLocales.length === 0
      ? messages.noTargetLocales
      : sourcePaths.length === 0
        ? messages.noSourceFiles
        : null;
  const fileCount = new Set(rows.map((row) => row.fileKey)).size;
  const undecidedCount = new Set(rows.filter(rowNeedsChoice).map((row) => row.fileKey)).size;
  const isFull = rows.length >= MAX_IMPORT_FILES;

  if (showResults) {
    return (
      <FormDialog
        open={open}
        onOpenChange={(next) => (next ? onOpenChange(true) : closeDialog())}
        size="2xl"
        title={
          <Row tagName="span" spacing="1u" alignY="center">
            <TranslationImportsTitleIcon phase={phase} />
            <FormattedMessage
              {...(phase === "working"
                ? messages.resultsTitleWorking
                : phase === "failed"
                  ? messages.resultsTitleFailed
                  : messages.resultsTitleDone)}
            />
          </Row>
        }
        description={<FormattedMessage {...messages.description} />}
        note={phase === "working" ? <FormattedMessage {...messages.closeWhileWorking} /> : null}
        closeOnly={<FormattedMessage {...(phase === "working" ? messages.close : messages.done)} />}
      >
        <TranslationImportResults
          organizationSlug={organizationSlug}
          projectId={projectId}
          branch={branch}
          rows={importRows}
          onNavigate={() => onOpenChange(false)}
        />
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else if (!isStarting) closeDialog();
      }}
      size="2xl"
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      progress={
        startRun.progress && startRun.progress.total > 1 ? (
          <OperationProgress
            label={<FormattedMessage {...messages.startingImports} />}
            {...startRun.progress}
            onStop={startRun.stop}
            isStopping={startRun.isStopping}
          />
        ) : null
      }
      note={
        undecidedCount > 0 ? (
          <FormattedMessage
            {...messages.filesNeedChoice}
            values={{ count: undecidedCount, total: fileCount }}
          />
        ) : null
      }
      closeOnly={blockedBecause ? <FormattedMessage {...messages.close} /> : null}
      submitIcon={<UploadSimpleIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.importFiles} values={{ count: fileCount }} />}
      submitDisabled={rows.length === 0 || undecidedCount > 0}
      pending={isStarting}
      onSubmit={() => void startImports()}
    >
      {blockedBecause ? (
        <Text size="small">
          <FormattedMessage {...blockedBecause} />
        </Text>
      ) : (
        <>
          <FileDropArea
            accept={FILE_ACCEPT}
            multiple
            allowFolder
            maxFiles={MAX_IMPORT_FILES - rows.length}
            size={rows.length === 0 ? "default" : "compact"}
            title={rows.length === 0 ? undefined : intl.formatMessage(messages.dropMoreFiles)}
            hint={<FormattedMessage {...messages.fileTypes} values={{ count: MAX_IMPORT_FILES }} />}
            disabled={isStarting || isFull}
            onFiles={(files) => void addFiles(files)}
          />
          {rows.length > 0 ? (
            <List variant="divided" aria-label={intl.formatMessage(messages.filesLabel)}>
              {rows.map((row) => (
                <ImportFileRowItem
                  key={row.key}
                  row={row}
                  sourcePaths={sourcePaths}
                  targetLocales={targetLocales}
                  disabled={isStarting}
                  onChange={(patch) => updateRow(row.key, patch)}
                  onRemove={() =>
                    setRows((current) => current.filter((entry) => entry.key !== row.key))
                  }
                />
              ))}
            </List>
          ) : null}
          <TranslationImportOptions
            status={status}
            onStatusChange={setStatus}
            protections={protections}
            onProtectionsChange={setProtections}
            disabled={isStarting}
            canApprove={canApprove}
          />
        </>
      )}
    </FormDialog>
  );
}

/** Why a file can't be imported yet. */
function RowProblem({ row }: { row: ImportFileRow }) {
  if (rowFormatMismatch(row)) {
    return (
      <FormattedMessage
        {...messages.formatMismatch}
        values={{ format: extensionLabel(row.sourcePath ?? "") }}
      />
    );
  }
  if (!row.locale && row.fileLocales.length > 0) {
    return (
      <FormattedMessage
        {...messages.localeNotInProject}
        values={{
          locale: <LanguageList locales={row.fileLocales} />,
          count: row.fileLocales.length,
        }}
      />
    );
  }
  if (!row.locale) {
    return <FormattedMessage {...(row.sourcePath ? messages.needsLocale : messages.needsBoth)} />;
  }
  return <FormattedMessage {...messages.needsSourceFile} />;
}

function ImportFileRowItem({
  row,
  sourcePaths,
  targetLocales,
  disabled,
  onChange,
  onRemove,
}: {
  row: ImportFileRow;
  sourcePaths: readonly string[];
  targetLocales: readonly string[];
  disabled: boolean;
  onChange: (patch: Partial<ImportFileRow>) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();

  return (
    <ListItem>
      <FileRow
        file={row.file}
        path={row.path}
        frame="none"
        disabled={disabled}
        onRemove={onRemove}
        problem={rowNeedsChoice(row) ? <RowProblem row={row} /> : null}
        into={
          <PropertyMenu
            name={intl.formatMessage(messages.sourceFileLabel)}
            value={
              row.sourcePath ? (
                <MiddleCutText>{row.sourcePath}</MiddleCutText>
              ) : (
                intl.formatMessage(messages.chooseSourceFile)
              )
            }
            empty={!row.sourcePath}
            icon={<ArrowElbowDownRightIcon />}
            showCaret
            width="2xl"
            disabled={disabled}
            searchPlaceholder={intl.formatMessage(messages.searchSourceFile)}
            groups={[
              {
                id: "files",
                options: sourcePaths.map((path) => ({
                  value: path,
                  label: path,
                  cutLabel: "middle",
                  icon: <FileKindIcon path={path} size="small" />,
                  checked: path === row.sourcePath,
                  onSelect: () => onChange({ sourcePath: path }),
                })),
              },
            ]}
          />
        }
        detail={
          row.totalUnits && row.translatedUnits !== null ? (
            <FormattedMessage
              {...(row.format === "xcstrings"
                ? messages.stringsTranslated
                : messages.unitsTranslated)}
              values={{ translated: row.translatedUnits, total: row.totalUnits }}
            />
          ) : null
        }
      >
        <LocaleMenu
          name={intl.formatMessage(messages.targetLocaleLabel)}
          value={row.locale}
          locales={targetLocales}
          placeholder={intl.formatMessage(messages.chooseLocale)}
          icon={<GlobeIcon />}
          showCaret
          disabled={disabled}
          onValueChange={(locale) => onChange({ locale })}
        />
      </FileRow>
    </ListItem>
  );
}
