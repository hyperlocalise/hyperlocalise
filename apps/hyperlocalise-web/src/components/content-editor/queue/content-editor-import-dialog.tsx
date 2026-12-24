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
import { useEffect, useState } from "react";
import { UploadSimpleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";
import { toast } from "sonner";

import { contentEditorImportDialogMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FileDropArea, FileRow } from "@/components/ui/file-drop-area";
import { FormDialog } from "@/components/ui/form-dialog";
import { Language } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import { StatusMark, type StatusKind } from "@/components/ui/status-badge";
import { Text } from "@/components/ui/typography";
import type {
  CatBilingualImportCounts,
  CatBilingualImportHandler,
} from "@/lib/projects/content-editor/content-editor-bilingual-import";
import { catBilingualImportAccept } from "@/lib/projects/content-editor/content-editor-filtered-export";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import {
  allowedTranslationImportProtections,
  TranslationImportOptions,
} from "@/packages/importing-translations/translation-import-options";

type ResultLine = { id: string; status: StatusKind; text: string };

/** What the import did, one line for each thing, with the rows it did not save last. */
function importResultLines(intl: IntlShape, result: CatBilingualImportCounts): ResultLine[] {
  const listKeys = (keys: readonly string[], count: number) => {
    const listed = keys.join(", ");
    const more = count - keys.length;
    return more > 0
      ? `${listed} ${intl.formatMessage(messages.importTagMismatchMore, { count: more })}`
      : listed;
  };
  const didNothing = result.imported <= 0 && result.unchanged <= 0;
  const protectedRows =
    (result.hidden ?? 0) +
    (result.locked ?? 0) +
    (result.equalToSource ?? 0) +
    (result.keptApproved ?? 0);
  const qaMustFix = result.qaMustFix ?? 0;
  const unmatchedOrEmpty = result.skipped - result.tagMismatch - protectedRows - qaMustFix;
  const lines: ResultLine[] = [
    didNothing
      ? { id: "none", status: "problem", text: intl.formatMessage(messages.noneImported) }
      : {
          id: "imported",
          status: "done",
          text: intl.formatMessage(messages.importSuccess, { imported: result.imported }),
        },
  ];
  if (!didNothing && result.unchanged > 0) {
    lines.push({
      id: "unchanged",
      status: "stopped",
      text: intl.formatMessage(messages.importUnchanged, { unchanged: result.unchanged }),
    });
  }
  if (protectedRows > 0) {
    lines.push({
      id: "protected",
      status: "stopped",
      text: intl.formatMessage(messages.importProtected, { count: protectedRows }),
    });
  }
  if (unmatchedOrEmpty > 0) {
    lines.push({
      id: "skipped",
      status: "stopped",
      text: intl.formatMessage(messages.importSkipped, { skipped: unmatchedOrEmpty }),
    });
  }
  if (qaMustFix > 0) {
    lines.push({
      id: "qa",
      status: "problem",
      text: intl.formatMessage(messages.importQaMustFix, {
        count: qaMustFix,
        keys: listKeys(result.qaMustFixKeys ?? [], qaMustFix),
      }),
    });
  }
  if (result.tagMismatch > 0) {
    // A row whose tags changed would download as the source text: say which.
    lines.push({
      id: "tags",
      status: "problem",
      text: intl.formatMessage(messages.importTagMismatch, {
        count: result.tagMismatch,
        keys: listKeys(result.tagMismatchKeys, result.tagMismatch),
      }),
    });
  }
  return lines;
}

/**
 * Imports one file with the strings of the queue. It closes when all went well. Otherwise it stays
 * and lists what was not saved, with the keys, so that people can fix the file.
 */
export function ContentEditorImportDialog({
  open,
  onOpenChange,
  locale,
  isImporting = false,
  canApprove = true,
  onImport,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  locale: string;
  isImporting?: boolean;
  /** Whether the person may approve on import. Otherwise rows always wait for review. */
  canApprove?: boolean;
  onImport: CatBilingualImportHandler;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<TranslationImportStatus>(defaultTranslationImportStatus);
  const [protections, setProtections] = useState<TranslationImportProtections>(
    defaultTranslationImportProtections,
  );
  const [resultLines, setResultLines] = useState<ResultLine[] | null>(null);
  const clearFailure = failure.clear;

  useEffect(() => {
    if (open) {
      setFile(null);
      setStatus(defaultTranslationImportStatus);
      setProtections(defaultTranslationImportProtections);
      setResultLines(null);
      clearFailure();
    }
  }, [open, clearFailure]);

  const chooseFile = (next: File | null) => {
    clearFailure();
    setFile(next);
  };

  const importFile = async () => {
    if (!file) return;
    clearFailure();
    try {
      const result = await onImport(
        file,
        canApprove ? status : defaultTranslationImportStatus,
        allowedTranslationImportProtections(protections, canApprove),
      );
      const lines = importResultLines(intl, result);
      if (lines.some((line) => line.status === "problem")) {
        setResultLines(lines);
        return;
      }
      toast.success(lines.map((line) => line.text).join(" "));
      onOpenChange(false);
    } catch (error) {
      failure.show(
        intl.formatMessage(messages.importFailed),
        error instanceof Error ? error.message : null,
      );
    }
  };

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={
        <FormattedMessage
          {...messages.description}
          values={{ locale: <Language locale={locale} show="name" /> }}
        />
      }
      showDescription={!resultLines}
      failure={failure.notice}
      closeOnly={resultLines ? <FormattedMessage {...messages.done} /> : null}
      submitIcon={<UploadSimpleIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.import} />}
      submitDisabled={!file}
      pending={isImporting}
      onSubmit={() => void importFile()}
    >
      {resultLines ? (
        <List aria-live="polite">
          {resultLines.map((line) => (
            <ListItem key={line.id}>
              <Row spacing="1u" alignY="start">
                <Box tagName="span" paddingTop="0.25u">
                  <StatusMark status={line.status} />
                </Box>
                <Text tagName="span" size="small" minWidth="0" breakBehavior="anywhere">
                  {line.text}
                </Text>
              </Row>
            </ListItem>
          ))}
        </List>
      ) : (
        <>
          {file ? (
            <FileRow
              file={file}
              frame="none"
              disabled={isImporting}
              onRemove={() => chooseFile(null)}
            />
          ) : (
            <FileDropArea
              accept={catBilingualImportAccept}
              hint={<FormattedMessage {...messages.fileTypes} />}
              onFiles={([picked]) => chooseFile(picked ?? null)}
            />
          )}
          <TranslationImportOptions
            status={status}
            onStatusChange={setStatus}
            protections={protections}
            onProtectionsChange={setProtections}
            disabled={isImporting}
            canApprove={canApprove}
          />
        </>
      )}
    </FormDialog>
  );
}
