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

import { Grid } from "@/components/ui/layout/grid";
import { FileDropArea, FilePickerButton, filePathInFolder } from "@/components/ui/file-drop-area";
import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FileTextIcon, UploadSimpleIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { OperationProgress } from "@/components/ui/operation-progress";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  TranslationImportProtectionOptions,
} from "@/packages/importing-translations/translation-import-protection-options";
import { TranslationImportStatusToggle } from "@/packages/importing-translations/translation-import-status-toggle";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { startTranslationImport } from "@/lib/projects/files/translation-import-client";
import { getSupportedFileTranslationAccept } from "@/lib/translation/file-formats";
import { List, ListItem } from "@/components/ui/list";
import { Language } from "@/components/ui/language";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";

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
  /** The locale (or locales) the file names, as written. */
  fileLocale: string | null;
  fileLocaleCount: number;
  /** The picked locale is the one the file, its name or its folder carries. */
  localeFromFile: boolean;
  format: BilingualFileFormat | null;
  translatedUnits: number | null;
  totalUnits: number | null;
};

function rowFormatMismatch(row: ImportFileRow) {
  return (
    Boolean(row.sourcePath) && !isTranslationFileCompatible(row.file.name, row.sourcePath ?? "")
  );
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

function dirname(path: string) {
  const slash = path.lastIndexOf("/");
  return slash === -1 ? "" : path.slice(0, slash + 1);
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
  const [formError, setFormError] = useState<string | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setStatus(defaultTranslationImportStatus);
    setProtections(defaultTranslationImportProtections);
    setImports(initialImports ?? []);
    setFormError(null);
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
        fileLocale: entry.fileLocale,
        fileLocaleCount: 1,
        localeFromFile: true,
        translatedUnits: entry.translatedUnits,
      }));
    }
    const fileLocale =
      fileLocales.length > 0 ? intl.formatList(fileLocales, { type: "conjunction" }) : null;
    // A folder can hold the source file too, so only a file that came alone takes the one language.
    const loneLocale =
      !fileLocale && path === file.name && targetLocales.length === 1 ? targetLocales[0] : null;
    return [
      {
        ...base,
        key: fileKey,
        locale: pathLocale ?? loneLocale ?? null,
        fileLocale,
        fileLocaleCount: fileLocales.length,
        localeFromFile: pathLocale !== null,
        translatedUnits: targets[0]?.translatedUnits ?? null,
      },
    ];
  };

  const addFiles = async (files: readonly File[]) => {
    setFormError(null);
    const existing = new Set(rows.map((row) => row.fileKey));
    const fresh = files
      .filter((file) => !existing.has(rowKey(file)))
      .slice(0, Math.max(0, MAX_IMPORT_FILES - rows.length));
    const added = (await Promise.all(fresh.map(rowsForFile))).flat();
    setRows((current) => [...current, ...added]);
  };

  const updateRow = (key: string, patch: Partial<ImportFileRow>) => {
    setFormError(null);
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const startImports = async () => {
    if (rows.length === 0) {
      setFormError(intl.formatMessage(messages.addFileFirst));
      return;
    }
    if (rows.some((row) => !row.sourcePath || !row.locale)) {
      setFormError(intl.formatMessage(messages.fixRowsFirst));
      return;
    }
    if (rows.some(rowFormatMismatch)) {
      setFormError(intl.formatMessage(messages.fixFormatFirst));
      return;
    }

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

  const blocked = targetLocales.length === 0 || sourcePaths.length === 0;

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (next) onOpenChange(true);
        else if (!isStarting) closeDialog();
      }}
    >
      <DialogContent size="lg">
        {showResults ? (
          <>
            <DialogHeader>
              <DialogTitle icon={<TranslationImportsTitleIcon phase={phase} />}>
                <FormattedMessage
                  {...(phase === "working"
                    ? messages.resultsTitleWorking
                    : phase === "failed"
                      ? messages.resultsTitleFailed
                      : messages.resultsTitleDone)}
                />
              </DialogTitle>
            </DialogHeader>
            <TranslationImportResults
              organizationSlug={organizationSlug}
              projectId={projectId}
              branch={branch}
              rows={importRows}
              onNavigate={() => onOpenChange(false)}
            />
            {phase === "working" ? (
              <Text size="xsmall" tone="subtle">
                <FormattedMessage {...messages.closeWhileWorking} />
              </Text>
            ) : null}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                <FormattedMessage {...(phase === "working" ? messages.close : messages.done)} />
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>
                <FormattedMessage {...messages.title} />
              </DialogTitle>
              <DialogDescription>
                <FormattedMessage {...messages.description} />
              </DialogDescription>
            </DialogHeader>

            {targetLocales.length === 0 ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.noTargetLocales} />
              </Text>
            ) : sourcePaths.length === 0 ? (
              <Text size="small" tone="subtle">
                <FormattedMessage {...messages.noSourceFiles} />
              </Text>
            ) : (
              <Rows spacing="1.5u" minWidth="0">
                <FileDropArea
                  accept={FILE_ACCEPT}
                  multiple
                  maxFiles={MAX_IMPORT_FILES - rows.length}
                  size="compact"
                  disabled={isStarting || rows.length >= MAX_IMPORT_FILES}
                  onFiles={(files) => void addFiles(files)}
                />
                <Row spacing="1u">
                  <FilePickerButton
                    directory
                    accept={FILE_ACCEPT}
                    maxFiles={MAX_IMPORT_FILES - rows.length}
                    disabled={isStarting || rows.length >= MAX_IMPORT_FILES}
                    onFiles={(files) => void addFiles(files)}
                  >
                    <FormattedMessage {...messages.chooseFolder} />
                  </FilePickerButton>
                </Row>

                {rows.length > 0 ? (
                  <List variant="divided" density="compact" frame="outline" maxHeight="medium">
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

                <TranslationImportStatusToggle
                  value={status}
                  onChange={setStatus}
                  disabled={isStarting}
                  canApprove={canApprove}
                />
                <TranslationImportProtectionOptions
                  value={protections}
                  onChange={setProtections}
                  disabled={isStarting}
                  canApprove={canApprove}
                />

                {startRun.progress && startRun.progress.total > 1 ? (
                  <OperationProgress
                    label={<FormattedMessage {...messages.startingImports} />}
                    {...startRun.progress}
                    onStop={startRun.stop}
                    isStopping={startRun.isStopping}
                  />
                ) : null}

                {formError ? (
                  <Text role="alert" size="small" tone="critical">
                    {formError}
                  </Text>
                ) : null}
              </Rows>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" disabled={isStarting} onClick={closeDialog}>
                <FormattedMessage {...messages.cancel} />
              </Button>
              {blocked ? null : (
                <Button type="button" pending={isStarting} onClick={() => void startImports()}>
                  <UploadSimpleIcon data-icon="inline-start" />
                  <FormattedMessage
                    {...messages.importFiles}
                    values={{ count: new Set(rows.map((row) => row.fileKey)).size }}
                  />
                </Button>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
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
  const localeMissingFromProject = Boolean(row.fileLocale) && !row.localeFromFile;

  return (
    <ListItem>
      <Rows spacing="1u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Text tagName="span" lineClamp={1} font="mono" size="xsmall" tone="content">
              {row.path}
            </Text>
          </Row>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.removeFile, { filename: row.path })}
            onClick={onRemove}
          >
            <XIcon />
          </Button>
        </Row>

        <Grid columns={{ base: 1, small: ["fill", { min: "0", max: "11rem" }] }} spacing="1u">
          <Select
            value={row.sourcePath ?? ""}
            onValueChange={(value) => onChange({ sourcePath: (value as string) || null })}
            disabled={disabled}
          >
            <SelectTrigger
              size="sm"
              width="full"
              aria-label={intl.formatMessage(messages.sourceFileLabel)}
            >
              <SelectValue>
                {row.sourcePath ? (
                  <Text tagName="span" lineClamp={1} font="mono" size="xsmall">
                    {row.sourcePath}
                  </Text>
                ) : (
                  <Text tagName="span" tone="subtle" size="inherit">
                    <FormattedMessage {...messages.chooseSourceFile} />
                  </Text>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {sourcePaths.map((sourcePath) => (
                <SelectItem key={sourcePath} value={sourcePath} label={sourcePath}>
                  <Text tagName="span" font="mono" size="xsmall">
                    <Text tagName="span" tone="subtle" size="inherit">
                      {dirname(sourcePath)}
                    </Text>
                    {basename(sourcePath)}
                  </Text>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          <Select
            value={row.locale ?? ""}
            onValueChange={(value) =>
              onChange({ locale: (value as string) || null, localeFromFile: false })
            }
            disabled={disabled}
          >
            <SelectTrigger
              size="sm"
              width="full"
              active={row.localeFromFile}
              aria-label={intl.formatMessage(messages.targetLocaleLabel)}
            >
              <SelectValue>
                {row.locale ? (
                  row.localeFromFile ? (
                    <FormattedMessage
                      {...messages.localeFromFile}
                      values={{ locale: <Language locale={row.locale} show="name" /> }}
                    />
                  ) : (
                    <Language locale={row.locale} show="name" />
                  )
                ) : (
                  <Text tagName="span" tone="subtle" size="inherit">
                    <FormattedMessage {...messages.chooseLocale} />
                  </Text>
                )}
              </SelectValue>
            </SelectTrigger>
            <SelectContent>
              {targetLocales.map((locale) => (
                <SelectItem
                  key={locale}
                  value={locale}
                  label={formatLocaleOptionLabel(intl, locale)}
                >
                  <Language locale={locale} />
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Grid>

        {rowFormatMismatch(row) ? (
          <Row tagName="p" spacing="1u" alignY="center" textSize="xsmall" textTone="critical">
            <WarningIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <FormattedMessage
              {...messages.formatMismatch}
              values={{ format: extensionLabel(row.sourcePath ?? "") }}
            />
          </Row>
        ) : localeMissingFromProject && !row.locale ? (
          <Row tagName="p" spacing="1u" alignY="center" textSize="xsmall" textTone="warn">
            <WarningIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <FormattedMessage
              {...messages.localeNotInProject}
              values={{
                locale: row.fileLocale ? <Language locale={row.fileLocale} show="code" /> : null,
                count: row.fileLocaleCount,
              }}
            />
          </Row>
        ) : row.totalUnits && row.translatedUnits !== null ? (
          <Text size="xsmall" tone="subtle">
            <FormattedMessage
              {...(row.format === "xcstrings"
                ? messages.stringsTranslated
                : messages.unitsTranslated)}
              values={{ translated: row.translatedUnits, total: row.totalUnits }}
            />
          </Text>
        ) : null}
      </Rows>
    </ListItem>
  );
}
