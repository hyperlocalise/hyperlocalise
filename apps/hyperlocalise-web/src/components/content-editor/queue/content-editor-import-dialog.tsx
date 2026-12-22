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
} from "@/components/translation-import/translation-import-protection-options";
import { TranslationImportStatusToggle } from "@/components/translation-import/translation-import-status-toggle";
import { Spinner } from "@/components/ui/spinner";
import type { CatBilingualImportHandler } from "@/lib/projects/content-editor/content-editor-bilingual-import";
import { catBilingualImportAccept } from "@/lib/projects/content-editor/content-editor-filtered-export";
import {
  defaultTranslationImportProtections,
  defaultTranslationImportStatus,
  type TranslationImportProtections,
  type TranslationImportStatus,
} from "@/lib/projects/files/translation-file-import-state-schema";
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
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} values={{ locale }} />
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">
            <FormattedMessage {...messages.fileLabel} />
          </p>
          <input
            ref={inputRef}
            type="file"
            accept={catBilingualImportAccept}
            className="sr-only"
            onChange={(event) => {
              setSelectedFile(event.target.files?.[0] ?? null);
              event.currentTarget.value = "";
            }}
          />
          <div className="flex items-center gap-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => inputRef.current?.click()}
              disabled={isImporting}
            >
              <FormattedMessage {...messages.chooseFile} />
            </Button>
            <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
              {selectedFile ? selectedFile.name : <FormattedMessage {...messages.noFileSelected} />}
            </span>
          </div>
        </div>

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
            disabled={isImporting || !selectedFile}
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
            {isImporting ? (
              <Spinner className="size-3.5 text-primary-foreground" data-icon="inline-start" />
            ) : (
              <UploadSimpleIcon data-icon="inline-start" />
            )}
            <FormattedMessage {...messages.import} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
