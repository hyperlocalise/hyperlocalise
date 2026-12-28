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

import { useEffect, useState, type ComponentProps, type ReactElement } from "react";
import { ArrowElbowDownRightIcon, GlobeIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { FileDropArea, FileRow, filePathInFolder } from "@/components/ui/file-drop-area";
import type { FileProgress } from "@/components/ui/file-progress";
import { FileProgressText, isOnItsWay } from "@/components/ui/file-progress-text";
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { FormDialog } from "@/components/ui/form-dialog";
import { LanguageList } from "@/components/ui/language";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import { OperationProgress } from "@/components/ui/operation-progress";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";

import { importTranslationsDialogMessages as messages } from "./import-translations-dialog.messages";
import {
  allowedTranslationImportProtections,
  TranslationImportOptions,
} from "./translation-import-options";
import {
  TranslationImportResults,
  translationImportsPhase,
  TranslationImportsTitleIcon,
  type TranslationImportResult,
} from "./translation-import-results";

const MAX_IMPORT_FILES = 20;

/** What a file says about itself, or what its name says when it holds nothing. */
export type ReadTranslationFile = {
  sourcePath: string | null;
  locale: string | null;
  /** The locales the file names, as written. */
  fileLocales: readonly string[];
  /** What its translations are counted in, when it can say how many it has. */
  countedIn: "strings" | "units";
  translatedUnits: number | null;
  totalUnits: number | null;
};

/** One import to start: a file and a locale. A String Catalog gives one row per locale. */
type ImportFileRow = ReadTranslationFile & {
  key: string;
  /** Identifies the picked file, shared by a String Catalog's rows. */
  fileKey: string;
  file: File;
  /** The file's path in the folder it came with, else its name. */
  path: string;
  /** It can't be translations of the source file that is chosen for it. */
  formatMismatch: boolean;
};

/** What to import, once people chose everything it needs. */
export type TranslationImport = {
  files: readonly { key: string; file: File; sourcePath: string; locale: string }[];
  status: TranslationImportStatus;
  protections: TranslationImportProtections;
};

function rowNeedsChoice(row: ImportFileRow) {
  return !row.sourcePath || !row.locale || row.formatMismatch;
}

function extensionLabel(path: string) {
  const dot = path.lastIndexOf(".");
  return dot === -1 ? basename(path) : path.slice(dot);
}

type ImportTranslationsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Source files a translated file can belong to. */
  sourcePaths: readonly string[];
  targetLocales: readonly string[];
  /** The kinds of files to choose from, as the `accept` of a file field. */
  accept: string;
  /** Reads a file before it is imported. It gives more than one when a file has many locales. */
  readFile: (file: File, path: string) => Promise<readonly ReadTranslationFile[]>;
  /** Whether a file can be translations of a source file, by their formats. */
  canBelongTo: (filename: string, sourcePath: string) => boolean;
  /** Whether the person may approve on import. Otherwise rows always wait for review. */
  canApprove?: boolean;
  /** Set while the imports are being started. */
  starting?: Omit<ComponentProps<typeof OperationProgress>, "label"> | null;
  /** How far each file is, by its key in `TranslationImport`, while `starting` is set. */
  sending?: ReadonlyMap<string, FileProgress>;
  onImport: (translationImport: TranslationImport) => void;
  /** The imports that were started. The dialog then shows how they go. */
  results: readonly TranslationImportResult[];
  /** The link that opens the imported translations of a result. */
  renderEditorLink: (result: TranslationImportResult) => ReactElement;
};

function basename(path: string) {
  return path.slice(path.lastIndexOf("/") + 1);
}

function rowKey(file: File) {
  return `${filePathInFolder(file)}:${file.size}:${file.lastModified}`;
}

/** Chooses files of translations to import, and shows how each import went. */
export function ImportTranslationsDialog({
  open,
  onOpenChange,
  sourcePaths,
  targetLocales,
  accept,
  readFile,
  canBelongTo,
  canApprove = true,
  starting = null,
  sending,
  onImport,
  results,
  renderEditorLink,
}: ImportTranslationsDialogProps) {
  const intl = useIntl();
  const [rows, setRows] = useState<ImportFileRow[]>([]);
  const [status, setStatus] = useState<TranslationImportStatus>(defaultTranslationImportStatus);
  const [protections, setProtections] = useState<TranslationImportProtections>(
    defaultTranslationImportProtections,
  );
  const isStarting = starting !== null;

  useEffect(() => {
    if (!open) return;
    setRows([]);
    setStatus(defaultTranslationImportStatus);
    setProtections(defaultTranslationImportProtections);
  }, [open]);

  const isMismatch = (file: File, sourcePath: string | null) =>
    sourcePath !== null && !canBelongTo(file.name, sourcePath);

  const rowsForFile = async (file: File): Promise<ImportFileRow[]> => {
    const fileKey = rowKey(file);
    const path = filePathInFolder(file);
    return (await readFile(file, path)).map((read, index) => ({
      ...read,
      key: `${fileKey}:${index}`,
      fileKey,
      file,
      path,
      formatMismatch: isMismatch(file, read.sourcePath),
    }));
  };

  const addFiles = async (files: readonly File[]) => {
    const existing = new Set(rows.map((row) => row.fileKey));
    const fresh = files
      .filter((file) => !existing.has(rowKey(file)))
      .slice(0, Math.max(0, MAX_IMPORT_FILES - rows.length));
    const added = (await Promise.all(fresh.map(rowsForFile))).flat();
    setRows((current) => [...current, ...added]);
  };

  const updateRow = (
    key: string,
    choice: Partial<Pick<ImportFileRow, "sourcePath" | "locale">>,
  ) => {
    setRows((current) =>
      current.map((row) => {
        if (row.key !== key) return row;
        const next = { ...row, ...choice };
        return { ...next, formatMismatch: isMismatch(next.file, next.sourcePath) };
      }),
    );
  };

  const startImport = () =>
    onImport({
      files: rows.flatMap(({ key, file, sourcePath, locale }) =>
        sourcePath !== null && locale !== null ? [{ key, file, sourcePath, locale }] : [],
      ),
      status: canApprove ? status : defaultTranslationImportStatus,
      protections: allowedTranslationImportProtections(protections, canApprove),
    });

  const blockedBecause =
    targetLocales.length === 0
      ? messages.noTargetLocales
      : sourcePaths.length === 0
        ? messages.noSourceFiles
        : null;
  const fileCount = new Set(rows.map((row) => row.fileKey)).size;
  const undecidedCount = new Set(rows.filter(rowNeedsChoice).map((row) => row.fileKey)).size;
  const isFull = rows.length >= MAX_IMPORT_FILES;

  if (results.length > 0) {
    const phase = translationImportsPhase(results);
    return (
      <FormDialog
        open={open}
        onOpenChange={onOpenChange}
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
        <TranslationImportResults results={results} renderEditorLink={renderEditorLink} />
      </FormDialog>
    );
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(next) => {
        if (next || !isStarting) onOpenChange(next);
      }}
      size="2xl"
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      progress={
        starting?.total !== undefined && starting.total > 1 ? (
          <OperationProgress
            label={<FormattedMessage {...messages.startingImports} />}
            {...starting}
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
      onSubmit={startImport}
    >
      {blockedBecause ? (
        <Text size="small">
          <FormattedMessage {...blockedBecause} />
        </Text>
      ) : (
        <>
          <FileDropArea
            accept={accept}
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
                  progress={
                    isStarting
                      ? (sending?.get(row.key) ?? { state: "waiting" })
                      : { state: "picked" }
                  }
                  disabled={isStarting}
                  onChange={(choice) => updateRow(row.key, choice)}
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
  if (row.formatMismatch) {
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
  progress,
  disabled,
  onChange,
  onRemove,
}: {
  row: ImportFileRow;
  sourcePaths: readonly string[];
  targetLocales: readonly string[];
  progress: FileProgress;
  disabled: boolean;
  onChange: (choice: Partial<Pick<ImportFileRow, "sourcePath" | "locale">>) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();

  return (
    <ListItem>
      <FileRow
        file={row.file}
        path={row.path}
        frame="none"
        progress={progress}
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
            icon={<ArrowElbowDownRightIcon className="rtl:-scale-x-100" />}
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
          isOnItsWay(progress) ? (
            <FileProgressText size={row.file.size} progress={progress} />
          ) : row.totalUnits && row.translatedUnits !== null ? (
            <FormattedMessage
              {...(row.countedIn === "strings"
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
