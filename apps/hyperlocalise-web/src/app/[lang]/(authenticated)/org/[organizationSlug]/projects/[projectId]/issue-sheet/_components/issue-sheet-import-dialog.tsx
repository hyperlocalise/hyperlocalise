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
import { useMemo, useState, type ReactNode } from "react";
import {
  ArrowLeftIcon,
  EyeIcon,
  HashIcon,
  KeyIcon,
  LinkIcon,
  ListIcon,
  PlusIcon,
  ProhibitIcon,
  TagIcon,
  TextAlignLeftIcon,
  TextTIcon,
  TranslateIcon,
  UploadSimpleIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { IssueColumnIcon } from "@/packages/queries/customizing-columns/issue-column-icon";
import { ProjectFilesIcon, QueuedIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";
import { List, ListItem } from "@/components/ui/list";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PropertyMenu, type PropertyMenuOption } from "@/components/ui/property-menu";
import { ResultList, type ResultLine } from "@/components/ui/result-list";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-client";
import type { GoSvcIssueSheetImportResult } from "@/lib/go-svc/go-svc-issue-sheet-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  ISSUE_SHEET_IMPORT_MAX_CONTENT_BYTES,
  issueSheetSystemFields,
  parseIssueSheetImportCsv,
  suggestIssueSheetImportMappings,
  type IssueSheetImportColumnMapping,
  type IssueSheetImportColumnType,
  type IssueSheetSuggestedMapping,
  type IssueSheetSystemField,
} from "@/lib/projects/issue-sheet/issue-sheet-csv-import";
import {
  ISSUE_SHEET_IMPORT_ACCEPT,
  ISSUE_SHEET_IMPORT_ACCEPT_ALL,
  issueSheetImportFormatFromFilename,
  type IssueSheetImportFormat,
} from "@/lib/projects/issue-sheet/issue-sheet-import-format";
import { issueSheetImportDialogMessages as messages } from "./issue-sheet-import-dialog.messages";
import { issueSheetSharedMessages as sharedMessages } from "./issue-sheet-shared.messages";

type IssueSheetColumn = {
  id: string;
  key: string;
  label: string;
  type: string;
  icon?: string | null;
};

type ImportStep = "upload" | "map" | "preview" | "done";

/** How many rows with a problem are listed. The rest are counted. */
const MAX_LISTED_ROWS = 50;

const MAX_SAMPLE_LENGTH = 100;

const createTypeValues: IssueSheetImportColumnType[] = ["text", "long_text", "select"];

const CREATE_TYPE_ICONS: Record<IssueSheetImportColumnType, ReactNode> = {
  text: <TextTIcon aria-hidden className="size-3.5" />,
  long_text: <TextAlignLeftIcon aria-hidden className="size-3.5" />,
  select: <ListIcon aria-hidden className="size-3.5" />,
};

const SYSTEM_FIELD_ICONS: Record<IssueSheetSystemField, ReactNode> = {
  title: <TextTIcon />,
  description: <TextAlignLeftIcon />,
  status: <QueuedIcon />,
  issue_type: <TagIcon />,
  target_locale: <TranslateIcon />,
  source_path: <ProjectFilesIcon />,
  segment_id: <KeyIcon />,
  external_ref: <HashIcon />,
  link_url: <LinkIcon />,
  assignee: <UserIcon />,
};

function systemFieldLabel(intl: IntlShape, field: IssueSheetSystemField) {
  switch (field) {
    case "title":
      return intl.formatMessage(messages.systemFieldTitle);
    case "description":
      return intl.formatMessage(messages.systemFieldDescription);
    case "status":
      return intl.formatMessage(messages.systemFieldStatus);
    case "issue_type":
      return intl.formatMessage(messages.systemFieldType);
    case "target_locale":
      return intl.formatMessage(messages.systemFieldLocale);
    case "source_path":
      return intl.formatMessage(messages.systemFieldSourcePath);
    case "segment_id":
      return intl.formatMessage(messages.systemFieldSegmentId);
    case "external_ref":
      return intl.formatMessage(messages.systemFieldExternalId);
    case "link_url":
      return intl.formatMessage(messages.systemFieldLinkUrl);
    case "assignee":
      return intl.formatMessage(messages.systemFieldAssignee);
  }
}

function createTypeLabel(intl: IntlShape, type: IssueSheetImportColumnType) {
  switch (type) {
    case "text":
      return intl.formatMessage(sharedMessages.columnTypeText);
    case "long_text":
      return intl.formatMessage(sharedMessages.columnTypeLongText);
    case "select":
      return intl.formatMessage(sharedMessages.columnTypeSelect);
  }
}

type MappingOption = {
  value: string;
  label: string;
  icon: ReactNode;
  target: IssueSheetImportColumnMapping;
};

function buildMappingOptions(columns: IssueSheetColumn[], intl: IntlShape) {
  const skip: MappingOption = {
    value: "skip",
    label: intl.formatMessage(messages.skipMapping),
    icon: <ProhibitIcon />,
    target: { kind: "skip" },
  };
  const fields = issueSheetSystemFields().map((field): MappingOption => ({
    value: `system:${field}`,
    label: systemFieldLabel(intl, field),
    icon: SYSTEM_FIELD_ICONS[field],
    target: { kind: "system", field },
  }));
  const ownColumns = columns
    .filter((column) => column.type !== "enrichment")
    .map((column): MappingOption => ({
      value: `column:${column.id}`,
      label: column.label,
      icon: <IssueColumnIcon iconId={column.icon ?? null} />,
      target: { kind: "column", columnId: column.id },
    }));
  return { skip, fields, ownColumns };
}

function mappingToSelectValue(target: IssueSheetImportColumnMapping) {
  if (target.kind === "skip") {
    return "skip";
  }
  if (target.kind === "system") {
    return `system:${target.field}`;
  }
  if (target.kind === "column") {
    return `column:${target.columnId}`;
  }
  return `create:${target.key}`;
}

export function IssueSheetImportDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  columns,
  onImported,
  format,
  projectPicker,
  fileDisabled = false,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  columns: IssueSheetColumn[];
  onImported: () => Promise<void>;
  format?: IssueSheetImportFormat;
  /** Above the file, when the project isn't known yet: an `OptionRow` to choose one. */
  projectPicker?: ReactNode;
  /** Until there is a project, and its columns are known. */
  fileDisabled?: boolean;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const [step, setStep] = useState<ImportStep>("upload");
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [csvContent, setCsvContent] = useState("");
  const [rows, setRows] = useState<string[][]>([]);
  const [mappings, setMappings] = useState<IssueSheetSuggestedMapping[]>([]);
  /** What each column was going to become, which stays in its list. */
  const [suggestions, setSuggestions] = useState<IssueSheetSuggestedMapping[]>([]);
  const [previewResult, setPreviewResult] = useState<GoSvcIssueSheetImportResult | null>(null);
  const failure = useFailureNotice();
  const importFailed = intl.formatMessage(messages.importFailed);

  const mappingOptions = useMemo(() => buildMappingOptions(columns, intl), [columns, intl]);
  const hasTitle = mappings.some(
    ({ target }) => target.kind === "system" && target.field === "title",
  );

  const reset = () => {
    setStep("upload");
    setFile(null);
    setFileError(null);
    setCsvContent("");
    setRows([]);
    setMappings([]);
    setSuggestions([]);
    setPreviewResult(null);
    failure.clear();
  };

  const close = () => {
    onOpenChange(false);
    reset();
  };

  const importMutation = useMutation({
    mutationFn: async (dryRun: boolean) => {
      try {
        return await goSvcClient.issueSheet.importCsv(organizationSlug, projectId, {
          content: csvContent,
          dryRun,
          mapping: mappings.map((entry) => ({
            csvHeader: entry.csvHeader,
            target: entry.target,
          })),
          options: { skipInvalidRows: true },
        });
      } catch (error) {
        throw new Error(
          (error instanceof GoSvcClientError && error.status !== null && error.message) ||
            importFailed,
          { cause: error },
        );
      }
    },
    onMutate: failure.clear,
    onError: (error) => failure.show(importFailed, error.message),
  });

  const handleFile = async (file: File) => {
    setFileError(null);
    const detectedFormat = issueSheetImportFormatFromFilename(file.name);
    if (!detectedFormat || (format && detectedFormat !== format)) {
      setFileError(intl.formatMessage(messages.uploadFileRequired));
      return;
    }
    if (file.size > ISSUE_SHEET_IMPORT_MAX_CONTENT_BYTES) {
      setFileError(intl.formatMessage(messages.fileTooLarge));
      return;
    }

    try {
      let content = "";
      let parsed: { headers: string[]; rows: string[][] };

      if (detectedFormat === "csv") {
        content = await file.text();
        parsed = parseIssueSheetImportCsv(content);
      } else {
        const spreadsheet =
          await import("@/lib/projects/issue-sheet/issue-sheet-spreadsheet-import");
        const workbook = spreadsheet.parseIssueSheetImportWorkbook(
          new Uint8Array(await file.arrayBuffer()),
        );
        parsed = workbook;
        content = workbook.content;
      }

      const suggested = suggestIssueSheetImportMappings({
        headers: parsed.headers,
        rows: parsed.rows,
        columns: columns.map((column) => ({
          id: column.id,
          key: column.key,
          label: column.label,
        })),
      });
      setCsvContent(content);
      setFile(file);
      setRows(parsed.rows);
      setMappings(suggested);
      setSuggestions(suggested);
      setPreviewResult(null);
      setStep("map");
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      setFileError(
        code === "issue_sheet_import_file_too_large" || code === "issue_sheet_import_too_many_rows"
          ? intl.formatMessage(messages.fileTooLarge)
          : code === "" || code.startsWith("issue_sheet_import_")
            ? intl.formatMessage(messages.parseFileFailed)
            : code,
      );
    }
  };

  const updateMapping = (columnIndex: number, target: IssueSheetImportColumnMapping) => {
    setMappings((current) =>
      current.map((entry, index) => (index === columnIndex ? { ...entry, target } : entry)),
    );
  };

  const updateCreateType = (columnIndex: number, type: IssueSheetImportColumnType) => {
    setMappings((current) =>
      current.map((entry, index) => {
        if (index !== columnIndex || entry.target.kind !== "create") {
          return entry;
        }
        return {
          csvHeader: entry.csvHeader,
          target: { ...entry.target, type },
        };
      }),
    );
  };

  const run = (dryRun: boolean) =>
    importMutation.mutate(dryRun, {
      onSuccess: async (result) => {
        setPreviewResult(result.import);
        setStep(dryRun ? "preview" : "done");
        if (!dryRun) await onImported();
      },
    });

  const isPreview = step === "preview";
  const created = previewResult?.created ?? 0;

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : close())}
      size="2xl"
      title={
        <FormattedMessage
          {...(isPreview
            ? messages.previewTitle
            : step === "done"
              ? messages.doneTitle
              : messages.title)}
        />
      }
      description={<FormattedMessage {...messages.description} />}
      top={
        step === "map" && file ? (
          <FileRow
            file={file}
            detail={
              <FormattedMessage
                {...messages.fileSummary}
                values={{
                  columns: intl.formatMessage(messages.columnsBadge, { count: mappings.length }),
                  rows: intl.formatMessage(messages.rowsBadge, { count: rows.length }),
                }}
              />
            }
            disabled={importMutation.isPending}
            onRemove={reset}
          />
        ) : null
      }
      failure={failure.notice}
      note={step === "map" && !hasTitle ? <FormattedMessage {...messages.titleMissing} /> : null}
      otherAction={
        isPreview ? (
          <Button
            variant="ghost"
            disabled={importMutation.isPending}
            onClick={() => {
              failure.clear();
              setStep("map");
            }}
          >
            <ArrowLeftIcon data-icon="inline-start" />
            <FormattedMessage {...messages.back} />
          </Button>
        ) : null
      }
      closeOnly={step === "done" ? <FormattedMessage {...messages.done} /> : null}
      submitIcon={
        isPreview ? (
          <UploadSimpleIcon data-icon="inline-start" />
        ) : (
          <EyeIcon data-icon="inline-start" />
        )
      }
      submitLabel={
        isPreview ? (
          <FormattedMessage {...messages.importIssues} values={{ count: created }} />
        ) : (
          <FormattedMessage {...messages.previewImport} />
        )
      }
      submitDisabled={isPreview ? created === 0 : step !== "map" || !hasTitle}
      pending={importMutation.isPending}
      onSubmit={() => run(!isPreview)}
    >
      {step === "upload" ? (
        <>
          {projectPicker}
          <FileDropArea
            accept={format ? ISSUE_SHEET_IMPORT_ACCEPT[format] : ISSUE_SHEET_IMPORT_ACCEPT_ALL}
            hint={<FormattedMessage {...messages.fileLimits} />}
            disabled={fileDisabled}
            error={fileError}
            onFiles={([picked]) => {
              if (picked) void handleFile(picked);
            }}
          />
        </>
      ) : null}
      {step === "map"
        ? mappings.map((entry, columnIndex) => (
            <MappingRow
              key={`${columnIndex}:${entry.csvHeader}`}
              entry={entry}
              suggestion={suggestions[columnIndex]?.target}
              sample={rows.map((row) => row[columnIndex]?.trim()).find(Boolean)}
              options={mappingOptions}
              disabled={importMutation.isPending}
              onTargetChange={(target) => updateMapping(columnIndex, target)}
              onTypeChange={(type) => updateCreateType(columnIndex, type)}
            />
          ))
        : null}
      {(isPreview || step === "done") && previewResult ? (
        <ResultList lines={importLines(intl, previewResult, step === "done")} />
      ) : null}
    </FormDialog>
  );
}

/** What the import will do, or did. */
function importLines(
  intl: IntlShape,
  result: GoSvcIssueSheetImportResult,
  done: boolean,
): ResultLine[] {
  const rowMessages = (list: readonly { row: number; message: string }[]) => (
    <List spacing="0.5u">
      {list.slice(0, MAX_LISTED_ROWS).map(({ row, message }, index) => (
        <ListItem key={`${row}-${index}`}>
          {row > 0 ? intl.formatMessage(messages.rowMessage, { row, message }) : message}
        </ListItem>
      ))}
      {list.length > MAX_LISTED_ROWS ? (
        <ListItem>
          <FormattedMessage
            {...messages.moreRows}
            values={{ count: list.length - MAX_LISTED_ROWS }}
          />
        </ListItem>
      ) : null}
    </List>
  );
  const lines: ResultLine[] = [
    {
      id: "created",
      status: result.created > 0 ? "done" : "stopped",
      text: intl.formatMessage(done ? messages.importSuccess : messages.toImportBadge, {
        count: result.created,
      }),
      detail:
        result.columnsCreated.length > 0
          ? intl.formatMessage(messages.newColumns, {
              columns: result.columnsCreated.map((column) => column.label).join(", "),
            })
          : null,
    },
  ];
  if (result.skippedDuplicates > 0) {
    lines.push({
      id: "duplicates",
      status: "stopped",
      text: intl.formatMessage(messages.duplicatesSkippedBadge, {
        count: result.skippedDuplicates,
      }),
    });
  }
  if (result.warnings.length > 0) {
    lines.push({
      id: "warnings",
      status: "problem",
      text: intl.formatMessage(messages.warningsTitle),
      detail: rowMessages(result.warnings),
    });
  }
  if (result.skippedInvalid > 0 || result.errors.length > 0) {
    lines.push({
      id: "invalid",
      status: "failed",
      text: intl.formatMessage(messages.invalidSkippedBadge, { count: result.skippedInvalid }),
      detail: result.errors.length > 0 ? rowMessages(result.errors) : null,
    });
  }
  return lines;
}

/** One column of the file, with an example of what is in it, and what it becomes. */
function MappingRow({
  entry,
  suggestion,
  sample,
  options,
  disabled,
  onTargetChange,
  onTypeChange,
}: {
  entry: IssueSheetSuggestedMapping;
  suggestion: IssueSheetImportColumnMapping | undefined;
  sample: string | undefined;
  options: ReturnType<typeof buildMappingOptions>;
  disabled: boolean;
  onTargetChange: (target: IssueSheetImportColumnMapping) => void;
  onTypeChange: (type: IssueSheetImportColumnType) => void;
}) {
  const intl = useIntl();
  const shortSample =
    sample && sample.length > MAX_SAMPLE_LENGTH ? `${sample.slice(0, MAX_SAMPLE_LENGTH)}…` : sample;
  const suggested = suggestion?.kind === "create" ? suggestion : null;
  const chosenValue = mappingToSelectValue(entry.target);
  const create: MappingOption[] = suggested
    ? [
        {
          value: mappingToSelectValue(suggested),
          label: intl.formatMessage(messages.createMapping, { label: suggested.label }),
          icon: <PlusIcon />,
          target: suggested,
        },
      ]
    : [];
  const first = [options.skip, ...create];
  const chosen = [...first, ...options.fields, ...options.ownColumns].find(
    ({ value }) => value === chosenValue,
  );
  const asRows = (list: readonly MappingOption[]) =>
    list.map(({ value, label, icon, target }): PropertyMenuOption => ({
      value,
      label,
      icon,
      checked: value === chosenValue,
      onSelect: () => onTargetChange(target),
    }));

  return (
    <OptionRow
      label={entry.csvHeader}
      help={
        sample ? <FormattedMessage {...messages.sample} values={{ sample: shortSample }} /> : null
      }
    >
      <PropertyMenu
        name={intl.formatMessage(messages.mappingFor, { column: entry.csvHeader })}
        value={chosen?.label ?? intl.formatMessage(messages.chooseMapping)}
        icon={chosen?.icon}
        empty={entry.target.kind === "skip"}
        showCaret
        disabled={disabled}
        searchPlaceholder={intl.formatMessage(messages.searchMapping)}
        groups={[
          { id: "first", options: asRows(first) },
          {
            id: "fields",
            heading: intl.formatMessage(messages.fieldsHeading),
            options: asRows(options.fields),
          },
          {
            id: "columns",
            heading: intl.formatMessage(messages.ownColumnsHeading),
            options: asRows(options.ownColumns),
          },
        ]}
      />
      {entry.target.kind === "create" ? (
        <OptionSelect
          label={intl.formatMessage(messages.columnTypeFor, { column: entry.csvHeader })}
          value={entry.target.type}
          disabled={disabled}
          onValueChange={onTypeChange}
          options={createTypeValues.map((value) => ({
            value,
            label: createTypeLabel(intl, value),
            icon: CREATE_TYPE_ICONS[value],
          }))}
        />
      ) : null}
    </OptionRow>
  );
}
