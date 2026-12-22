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
import { useMemo, useRef, useState } from "react";
import { ArrowLeftIcon, CheckIcon, EyeIcon, UploadSimpleIcon } from "@phosphor-icons/react";
import { useMutation } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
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
import { Rows } from "@/components/ui/layout/rows";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Text, TypographyP } from "@/components/ui/typography";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  TableRowHeader,
} from "@/components/ui/table";
import { List, ListItem } from "@/components/ui/list";

import { issueSheetImportDialogMessages as messages } from "./issue-sheet-import-dialog.messages";
import { issueSheetSharedMessages as sharedMessages } from "./issue-sheet-shared.messages";

type IssueSheetColumn = {
  id: string;
  key: string;
  label: string;
  type: string;
};

type ImportStep = "upload" | "map" | "preview" | "done";

const createTypeValues: IssueSheetImportColumnType[] = ["text", "long_text", "select"];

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

function buildMappingOptions(columns: IssueSheetColumn[], intl: IntlShape) {
  const options: { value: string; label: string; target: IssueSheetImportColumnMapping }[] = [
    {
      value: "skip",
      label: intl.formatMessage(messages.skipMapping),
      target: { kind: "skip" },
    },
  ];

  for (const field of issueSheetSystemFields()) {
    options.push({
      value: `system:${field}`,
      label: systemFieldLabel(intl, field),
      target: { kind: "system", field },
    });
  }

  for (const column of columns) {
    if (column.type === "enrichment") {
      continue;
    }
    options.push({
      value: `column:${column.id}`,
      label: column.label,
      target: { kind: "column", columnId: column.id },
    });
  }

  return options;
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
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  columns: IssueSheetColumn[];
  onImported: () => Promise<void>;
  format?: IssueSheetImportFormat;
}) {
  const intl = useIntl();
  const { client: goSvcClient } = useGoSvcClient();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<ImportStep>("upload");
  const [csvContent, setCsvContent] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [previewRows, setPreviewRows] = useState<string[][]>([]);
  const [mappings, setMappings] = useState<IssueSheetSuggestedMapping[]>([]);
  const [previewResult, setPreviewResult] = useState<GoSvcIssueSheetImportResult | null>(null);

  const emptyValue = intl.formatMessage(sharedMessages.emptyValue);
  const importFailed = intl.formatMessage(messages.importFailed);

  const mappingOptions = useMemo(() => buildMappingOptions(columns, intl), [columns, intl]);

  const createTypeItems = createTypeValues.map((value) => ({
    value,
    label: createTypeLabel(intl, value),
  }));

  const reset = () => {
    setStep("upload");
    setCsvContent("");
    setHeaders([]);
    setPreviewRows([]);
    setMappings([]);
    setPreviewResult(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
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
    onError: (error) => toast.error(error instanceof Error ? error.message : importFailed),
  });

  const handleFile = async (file: File) => {
    const detectedFormat = issueSheetImportFormatFromFilename(file.name);
    if (!detectedFormat || (format && detectedFormat !== format)) {
      toast.error(intl.formatMessage(messages.uploadFileRequired));
      return;
    }
    if (file.size > ISSUE_SHEET_IMPORT_MAX_CONTENT_BYTES) {
      toast.error(intl.formatMessage(messages.parseFileFailed));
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

      const suggestions = suggestIssueSheetImportMappings({
        headers: parsed.headers,
        rows: parsed.rows,
        columns: columns.map((column) => ({
          id: column.id,
          key: column.key,
          label: column.label,
        })),
      });
      setCsvContent(content);
      setHeaders(parsed.headers);
      setPreviewRows(parsed.rows.slice(0, 5));
      setMappings(suggestions);
      setPreviewResult(null);
      setStep("map");
    } catch (error) {
      const code = error instanceof Error ? error.message : "";
      toast.error(
        code === "issue_sheet_import_invalid_spreadsheet" ||
          code === "issue_sheet_import_file_too_large" ||
          code === "issue_sheet_import_too_many_rows" ||
          code === "issue_sheet_import_unclosed_quote" ||
          code === "issue_sheet_import_empty_csv"
          ? intl.formatMessage(messages.parseFileFailed)
          : error instanceof Error
            ? error.message
            : intl.formatMessage(messages.parseFileFailed),
      );
    }
  };

  const updateMapping = (columnIndex: number, optionValue: string) => {
    setMappings((current) =>
      current.map((entry, index) => {
        if (index !== columnIndex) {
          return entry;
        }
        const option = mappingOptions.find((item) => item.value === optionValue);
        if (option) {
          return { csvHeader: entry.csvHeader, target: option.target };
        }
        return entry;
      }),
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

  const runPreview = async () => {
    const result = await importMutation.mutateAsync(true);
    setPreviewResult(result.import);
    setStep("preview");
  };

  const runImport = async () => {
    const result = await importMutation.mutateAsync(false);
    setPreviewResult(result.import);
    await onImported();
    toast.success(intl.formatMessage(messages.importSuccess, { count: result.import.created }));
    setStep("done");
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          close();
          return;
        }
        onOpenChange(true);
      }}
    >
      <DialogContent size="3xl" scroll="content">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

        {step === "upload" ? (
          <div className="space-y-4">
            <button
              type="button"
              className="flex w-full flex-col items-center justify-center gap-3 rounded-2xl border border-dashed bg-muted/20 px-6 py-10 text-center"
              onClick={() => fileInputRef.current?.click()}
            >
              <UploadSimpleIcon className="size-8 text-muted-foreground" />
              <div>
                <TypographyP weight="medium">
                  <FormattedMessage {...messages.chooseFile} />
                </TypographyP>
                <TypographyP size="small" tone="subtle">
                  <FormattedMessage {...messages.fileLimits} />
                </TypographyP>
              </div>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept={format ? ISSUE_SHEET_IMPORT_ACCEPT[format] : ISSUE_SHEET_IMPORT_ACCEPT_ALL}
              className="hidden"
              onChange={(event) => {
                const file = event.currentTarget.files?.[0];
                if (file) {
                  void handleFile(file);
                }
              }}
            />
          </div>
        ) : null}

        {step === "map" ? (
          <div className="space-y-4">
            <Row spacing="1u" wrap="wrap" constrainChildren={false}>
              <Badge variant="secondary">
                <FormattedMessage {...messages.columnsBadge} values={{ count: headers.length }} />
              </Badge>
              <Badge variant="secondary">
                <FormattedMessage
                  {...messages.previewRowsBadge}
                  values={{ count: previewRows.length }}
                />
              </Badge>
            </Row>

            <Table frame="outline">
              <TableHeader background="muted">
                <TableRow>
                  <TableHead>
                    <FormattedMessage {...messages.csvColumnHeader} />
                  </TableHead>
                  <TableHead>
                    <FormattedMessage {...messages.mapsToHeader} />
                  </TableHead>
                  <TableHead>
                    <FormattedMessage {...messages.sampleHeader} />
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {mappings.map((entry, columnIndex) => {
                  const sample =
                    previewRows
                      .map((row) => row[columnIndex] ?? "")
                      .find((value) => value.trim()) ?? emptyValue;
                  const createLabel =
                    entry.target.kind === "create"
                      ? intl.formatMessage(messages.createMapping, {
                          label: entry.target.label,
                        })
                      : null;
                  return (
                    <TableRow key={`${columnIndex}:${entry.csvHeader}`}>
                      <TableRowHeader>{entry.csvHeader}</TableRowHeader>
                      <TableCell>
                        <Rows spacing="1u">
                          <Select
                            value={mappingToSelectValue(entry.target)}
                            items={
                              createLabel
                                ? [
                                    ...mappingOptions,
                                    {
                                      value: mappingToSelectValue(entry.target),
                                      label: createLabel,
                                    },
                                  ]
                                : mappingOptions
                            }
                            onValueChange={(value) => updateMapping(columnIndex, value ?? "skip")}
                          >
                            <SelectTrigger width="full" className="min-w-48">
                              <SelectValue
                                placeholder={intl.formatMessage(messages.chooseMapping)}
                              />
                            </SelectTrigger>
                            <SelectContent>
                              {mappingOptions.map((option) => (
                                <SelectItem
                                  key={option.value}
                                  value={option.value}
                                  label={option.label}
                                >
                                  {option.label}
                                </SelectItem>
                              ))}
                              {entry.target.kind === "create" && createLabel ? (
                                <SelectItem
                                  value={`create:${entry.target.key}`}
                                  label={createLabel}
                                >
                                  {createLabel}
                                </SelectItem>
                              ) : null}
                            </SelectContent>
                          </Select>
                          {entry.target.kind === "create" ? (
                            <Select
                              value={entry.target.type}
                              items={createTypeItems}
                              onValueChange={(value) =>
                                updateCreateType(
                                  columnIndex,
                                  (value ?? "text") as IssueSheetImportColumnType,
                                )
                              }
                            >
                              <SelectTrigger width="full" className="min-w-48">
                                <SelectValue
                                  placeholder={intl.formatMessage(messages.columnTypePlaceholder)}
                                />
                              </SelectTrigger>
                              <SelectContent>
                                {createTypeItems.map((type) => (
                                  <SelectItem
                                    key={type.value}
                                    value={type.value}
                                    label={type.label}
                                  >
                                    {type.label}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          ) : null}
                        </Rows>
                      </TableCell>
                      <TableCell tone="subtle" overflow="truncate" maxWidth="medium">
                        {sample}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        ) : null}

        {step === "preview" && previewResult ? (
          <div className="space-y-4">
            <Row spacing="1u" wrap="wrap" constrainChildren={false}>
              <Badge variant="secondary">
                <FormattedMessage
                  {...messages.rowsBadge}
                  values={{ count: previewResult.totalRows }}
                />
              </Badge>
              <Badge variant="success">
                <FormattedMessage
                  {...messages.toImportBadge}
                  values={{ count: previewResult.created }}
                />
              </Badge>
              <Badge variant="outline">
                <FormattedMessage
                  {...messages.duplicatesSkippedBadge}
                  values={{ count: previewResult.skippedDuplicates }}
                />
              </Badge>
              <Badge variant="warning">
                <FormattedMessage
                  {...messages.invalidSkippedBadge}
                  values={{ count: previewResult.skippedInvalid }}
                />
              </Badge>
            </Row>
            {previewResult.columnsCreated.length > 0 ? (
              <TypographyP size="small" tone="subtle">
                <FormattedMessage
                  {...messages.newColumns}
                  values={{
                    columns: previewResult.columnsCreated.map((column) => column.label).join(", "),
                  }}
                />
              </TypographyP>
            ) : null}
            {previewResult.warnings.length > 0 ? (
              <div className="rounded-xl border bg-muted/20 p-3 text-sm">
                <Text weight="medium" size="inherit">
                  <FormattedMessage {...messages.warningsTitle} />
                </Text>
                <div className="mt-2">
                  <List spacing="0.5u" tone="subtle">
                    {previewResult.warnings.slice(0, 8).map((warning, index) => (
                      <ListItem key={`${warning.row}-${index}`}>
                        {warning.row > 0
                          ? intl.formatMessage(messages.rowMessage, {
                              row: warning.row,
                              message: warning.message,
                            })
                          : warning.message}
                      </ListItem>
                    ))}
                  </List>
                </div>
              </div>
            ) : null}
            {previewResult.errors.length > 0 ? (
              <div className="rounded-xl border border-destructive-border bg-destructive-muted p-3 text-sm">
                <Text weight="medium" tone="critical" size="inherit">
                  <FormattedMessage {...messages.errorsTitle} />
                </Text>
                <div className="mt-2">
                  <List spacing="0.5u" tone="subtle">
                    {previewResult.errors.slice(0, 8).map((error, index) => (
                      <ListItem key={`${error.row}-${index}`}>
                        {intl.formatMessage(messages.rowMessage, {
                          row: error.row,
                          message: error.message,
                        })}
                      </ListItem>
                    ))}
                  </List>
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {step === "done" && previewResult ? (
          <div className="space-y-3">
            <TypographyP size="small">
              {[
                intl.formatMessage(messages.importSummaryCreated, {
                  count: previewResult.created,
                }),
                intl.formatMessage(messages.importSummaryDuplicates, {
                  count: previewResult.skippedDuplicates,
                }),
                intl.formatMessage(messages.importSummaryInvalid, {
                  count: previewResult.skippedInvalid,
                }),
              ].join(" ")}
            </TypographyP>
          </div>
        ) : null}

        <DialogFooter align="spaceBetween">
          <Button variant="ghost" onClick={close}>
            <FormattedMessage {...messages.close} />
          </Button>
          <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
            {step === "map" ? (
              <>
                <Button variant="outline" onClick={() => setStep("upload")}>
                  <ArrowLeftIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.back} />
                </Button>
                <Button onClick={() => void runPreview()} disabled={importMutation.isPending}>
                  <EyeIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.previewImport} />
                </Button>
              </>
            ) : null}
            {step === "preview" ? (
              <>
                <Button variant="outline" onClick={() => setStep("map")}>
                  <ArrowLeftIcon data-icon="inline-start" />
                  <FormattedMessage {...messages.back} />
                </Button>
                <Button
                  onClick={() => void runImport()}
                  disabled={importMutation.isPending || previewResult?.created === 0}
                >
                  <UploadSimpleIcon data-icon="inline-start" />
                  <FormattedMessage
                    {...messages.importIssues}
                    values={{ count: previewResult?.created ?? 0 }}
                  />
                </Button>
              </>
            ) : null}
            {step === "done" ? (
              <Button onClick={close}>
                <CheckIcon data-icon="inline-start" />
                <FormattedMessage {...messages.done} />
              </Button>
            ) : null}
          </Row>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
