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
import { useEffect, useRef, useState } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { contentEditorImportDialogMessages as messages } from "@/components/content-editor/shared/content-editor-chrome.messages";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  allowedTranslationImportProtections,
  TranslationImportProtectionOptions,
} from "@/packages/importing-translations/translation-import-protection-options";
import { TranslationImportStatusToggle } from "@/packages/importing-translations/translation-import-status-toggle";
import type { CatBilingualImportHandler } from "@/lib/projects/content-editor/content-editor-bilingual-import";
import { catBilingualImportAccept } from "@/lib/projects/content-editor/content-editor-filtered-export";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { Rows } from "@/components/ui/layout/rows";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import { Language } from "@/components/ui/language";
import { UploadSimpleIcon } from "@phosphor-icons/react";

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
  const inputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [status, setStatus] = useState<TranslationImportStatus>(defaultTranslationImportStatus);
  const [protections, setProtections] = useState<TranslationImportProtections>(
    defaultTranslationImportProtections,
  );

  useEffect(() => {
    if (open) {
      setSelectedFile(null);
      setStatus(defaultTranslationImportStatus);
      setProtections(defaultTranslationImportProtections);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...messages.description}
              values={{ locale: <Language locale={locale} show="code" /> }}
            />
          </DialogDescription>
        </DialogHeader>

        <Rows spacing="1u">
          <Text size="small" weight="medium" tone="content">
            <FormattedMessage {...messages.fileLabel} />
          </Text>
          <input
            ref={inputRef}
            type="file"
            accept={catBilingualImportAccept}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              setSelectedFile(event.target.files?.[0] ?? null);
              event.currentTarget.value = "";
            }}
          />
          <Row spacing="1.5u" alignY="center">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={isImporting}
            >
              <FormattedMessage {...messages.chooseFile} />
            </Button>
            <Text tagName="span" minWidth="0" lineClamp={1} font="mono" size="xsmall" tone="subtle">
              {selectedFile ? selectedFile.name : <FormattedMessage {...messages.noFileSelected} />}
            </Text>
          </Row>
        </Rows>

        <TranslationImportStatusToggle
          value={status}
          onChange={setStatus}
          disabled={isImporting}
          canApprove={canApprove}
        />
        <TranslationImportProtectionOptions
          value={protections}
          onChange={setProtections}
          disabled={isImporting}
          canApprove={canApprove}
        />

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            pending={isImporting}
            disabled={!selectedFile}
            onClick={() => {
              if (!selectedFile) {
                return;
              }
              void onImport(
                selectedFile,
                canApprove ? status : defaultTranslationImportStatus,
                allowedTranslationImportProtections(protections, canApprove),
              )
                .then((result) => {
                  const summary: string[] = [];
                  const listKeys = (keys: readonly string[], count: number) => {
                    const listed = keys.join(", ");
                    const more = count - keys.length;
                    return more > 0
                      ? `${listed} ${intl.formatMessage(messages.importTagMismatchMore, { count: more })}`
                      : listed;
                  };
                  if (result.imported <= 0 && result.unchanged <= 0) {
                    summary.push(intl.formatMessage(messages.noneImported));
                  } else {
                    summary.push(
                      intl.formatMessage(messages.importSuccess, {
                        imported: result.imported,
                      }),
                    );
                    if (result.unchanged > 0) {
                      summary.push(
                        intl.formatMessage(messages.importUnchanged, {
                          unchanged: result.unchanged,
                        }),
                      );
                    }
                  }
                  const protectedRows =
                    (result.hidden ?? 0) +
                    (result.locked ?? 0) +
                    (result.equalToSource ?? 0) +
                    (result.keptApproved ?? 0);
                  const qaMustFix = result.qaMustFix ?? 0;
                  const unmatchedOrEmpty =
                    result.skipped - result.tagMismatch - protectedRows - qaMustFix;
                  if (protectedRows > 0) {
                    summary.push(
                      intl.formatMessage(messages.importProtected, { count: protectedRows }),
                    );
                  }
                  if (qaMustFix > 0) {
                    summary.push(
                      intl.formatMessage(messages.importQaMustFix, {
                        count: qaMustFix,
                        keys: listKeys(result.qaMustFixKeys ?? [], qaMustFix),
                      }),
                    );
                  }
                  if (unmatchedOrEmpty > 0 && (result.imported > 0 || result.unchanged > 0)) {
                    summary.push(
                      intl.formatMessage(messages.importSkipped, { skipped: unmatchedOrEmpty }),
                    );
                  }
                  if (result.tagMismatch > 0) {
                    // A row whose tags changed would download as the source text: say which.
                    summary.push(
                      intl.formatMessage(messages.importTagMismatch, {
                        count: result.tagMismatch,
                        keys: listKeys(result.tagMismatchKeys, result.tagMismatch),
                      }),
                    );
                    toast.warning(summary.join(" "));
                  } else if (qaMustFix > 0) {
                    toast.warning(summary.join(" "));
                  } else {
                    toast.success(summary.join(" "));
                  }
                  onOpenChange(false);
                })
                .catch((error: unknown) => {
                  toast.error(
                    error instanceof Error
                      ? error.message
                      : intl.formatMessage(messages.importFailed),
                  );
                });
            }}
          >
            <UploadSimpleIcon data-icon="inline-start" />
            <FormattedMessage {...messages.import} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
