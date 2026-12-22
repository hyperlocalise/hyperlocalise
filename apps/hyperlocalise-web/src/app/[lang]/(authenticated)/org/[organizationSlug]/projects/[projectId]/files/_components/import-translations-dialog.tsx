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

import { useEffect, useRef, useState, type DragEvent } from "react";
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
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  inspectTranslationFile,
  isTranslationFileCompatible,
  matchProjectLocale,
  matchProjectLocaleInFilename,
  matchSourcePathForTranslationFile,
  type BilingualFileFormat,
} from "@/lib/projects/files/bilingual-file-inspection";
import {
  allowedTranslationImportProtections,
  TranslationImportProtectionOptions,
} from "@/components/translation-import/translation-import-protection-options";
import { TranslationImportStatusToggle } from "@/components/translation-import/translation-import-status-toggle";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { startTranslationImport } from "@/lib/projects/files/translation-import-client";
import { cn } from "@/lib/primitives/cn";
import { getSupportedFileTranslationAccept } from "@/lib/translation/file-formats";
import { List, ListItem } from "@/components/ui/list";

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
  sourcePath: string | null;
  locale: string | null;
  /** The locale (or locales) the file names, as written. */
  fileLocale: string | null;
  fileLocaleCount: number;
  /** The picked locale is the one the file, or its name, carries. */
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
  return `${file.name}:${file.size}:${file.lastModified}`;
}

function isDraggingFiles(event: DragEvent) {
  return Array.from(event.dataTransfer.types).includes("Files");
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
  const inputRef = useRef<HTMLInputElement>(null);
  const [rows, setRows] = useState<ImportFileRow[]>([]);
  const [status, setStatus] = useState<TranslationImportStatus>(defaultTranslationImportStatus);
  const [protections, setProtections] = useState<TranslationImportProtections>(
    defaultTranslationImportProtections,
  );
  const [imports, setImports] = useState<readonly StartedTranslationImport[]>([]);
  const [isStarting, setIsStarting] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const finishedRef = useRef(false);

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setStatus(defaultTranslationImportStatus);
    setProtections(defaultTranslationImportProtections);
    setImports(initialImports ?? []);
    setIsStarting(false);
    setIsDragOver(false);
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
    // JSON and most other formats name no locale inside, so their file name is all there is.
    const filenameLocale =
      fileLocales.length === 0 ? matchProjectLocaleInFilename(file.name, targetLocales) : null;
    const base = {
      fileKey,
      file,
      sourcePath:
        initialSourcePath ??
        matchSourcePathForTranslationFile(file.name, sourcePaths, {
          locale: matched[0]?.fileLocale ?? fileLocales[0] ?? filenameLocale,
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
    return [
      {
        ...base,
        key: fileKey,
        locale:
          filenameLocale ??
          (!fileLocale && targetLocales.length === 1 ? (targetLocales[0] ?? null) : null),
        fileLocale,
        fileLocaleCount: fileLocales.length,
        localeFromFile: filenameLocale !== null,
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

    setIsStarting(true);
    const started: StartedTranslationImport[] = [];
    for (const row of rows) {
      const sourcePath = row.sourcePath as string;
      const locale = row.locale as string;
      try {
        const { id } = await startTranslationImport(goSvcClient, {
          organizationSlug,
          projectId,
          file: row.file,
          sourcePath,
          locale,
          status: canApprove ? status : defaultTranslationImportStatus,
          protections: allowedTranslationImportProtections(protections, canApprove),
          branch,
          fallbackMessage: intl.formatMessage(messages.importFailed),
        });
        started.push({ key: row.key, sourcePath, locale, importId: id, startError: null });
      } catch (error) {
        started.push({
          key: row.key,
          sourcePath,
          locale,
          importId: null,
          startError:
            error instanceof Error && error.message
              ? error.message
              : intl.formatMessage(messages.importFailed),
        });
      }
    }
    setIsStarting(false);
    setImports(started);
  };

  const onDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    void addFiles(Array.from(event.dataTransfer.files));
  };

  const blocked = targetLocales.length === 0 || sourcePaths.length === 0;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? onOpenChange(true) : closeDialog())}>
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
              <div className="min-w-0 space-y-3">
                <input
                  ref={inputRef}
                  type="file"
                  multiple
                  accept={FILE_ACCEPT}
                  className="sr-only"
                  tabIndex={-1}
                  onChange={(event) => {
                    void addFiles(Array.from(event.target.files ?? []));
                    event.currentTarget.value = "";
                  }}
                />
                <div
                  onDragOver={(event) => {
                    if (!isDraggingFiles(event)) return;
                    event.preventDefault();
                    setIsDragOver(true);
                  }}
                  onDragLeave={() => setIsDragOver(false)}
                  onDrop={onDrop}
                  className={cn(
                    "flex items-center justify-center gap-2 rounded-md border border-dashed border-border px-4 py-4 text-sm text-muted-foreground transition-colors",
                    isDragOver && "border-primary bg-primary-muted text-foreground",
                  )}
                >
                  <UploadSimpleIcon className="size-4" aria-hidden="true" />
                  {isDragOver ? (
                    <FormattedMessage {...messages.dropzoneActive} />
                  ) : (
                    <FormattedMessage
                      {...messages.dropzone}
                      values={{
                        choose: (chunks) => (
                          <Button
                            type="button"
                            variant="link"
                            className="underline-offset-2"
                            onClick={() => inputRef.current?.click()}
                          >
                            {chunks}
                          </Button>
                        ),
                      }}
                    />
                  )}
                </div>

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

                {formError ? (
                  <Text role="alert" size="small" tone="critical">
                    {formError}
                  </Text>
                ) : null}
              </div>
            )}

            <DialogFooter>
              <Button type="button" variant="outline" onClick={closeDialog}>
                <FormattedMessage {...messages.cancel} />
              </Button>
              {blocked ? null : (
                <Button type="button" disabled={isStarting} onClick={() => void startImports()}>
                  {isStarting ? (
                    <Spinner className="size-4" data-icon="inline-start" />
                  ) : (
                    <UploadSimpleIcon data-icon="inline-start" />
                  )}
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
      <div className="space-y-2">
        <Row spacing="1u" alignX="spaceBetween" alignY="center">
          <span className="flex min-w-0 items-center gap-2">
            <FileTextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <Text tagName="span" lineClamp={1} font="mono" size="xsmall" tone="content">
              {row.file.name}
            </Text>
          </span>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            disabled={disabled}
            aria-label={intl.formatMessage(messages.removeFile, { filename: row.file.name })}
            onClick={onRemove}
          >
            <XIcon />
          </Button>
        </Row>

        <div className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,11rem)]">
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
              className={cn(
                "w-full min-w-0",
                row.localeFromFile && "border-primary-border bg-primary-muted text-primary",
              )}
              aria-label={intl.formatMessage(messages.targetLocaleLabel)}
            >
              <SelectValue>
                {row.locale ? (
                  row.localeFromFile ? (
                    <FormattedMessage
                      {...messages.localeFromFile}
                      values={{ locale: row.locale }}
                    />
                  ) : (
                    row.locale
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
                <SelectItem key={locale} value={locale} label={locale}>
                  {locale}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {rowFormatMismatch(row) ? (
          <p className="flex items-center gap-1.5 text-xs text-destructive">
            <WarningIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <FormattedMessage
              {...messages.formatMismatch}
              values={{ format: extensionLabel(row.sourcePath ?? "") }}
            />
          </p>
        ) : localeMissingFromProject && !row.locale ? (
          <p className="flex items-center gap-1.5 text-xs text-warning">
            <WarningIcon className="size-3.5 shrink-0" aria-hidden="true" />
            <FormattedMessage
              {...messages.localeNotInProject}
              values={{ locale: row.fileLocale, count: row.fileLocaleCount }}
            />
          </p>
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
      </div>
    </ListItem>
  );
}
