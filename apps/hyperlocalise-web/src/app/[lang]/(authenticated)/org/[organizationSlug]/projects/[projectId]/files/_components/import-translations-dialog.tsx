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
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl } from "react-intl";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { readApiResponseError } from "@/lib/api-error";
import {
  getSupportedFileTranslationAccept,
  inferSupportedFileTranslationFileFormat,
  inferSupportedOfficeTranslationFileFormat,
  type SupportedOfficeTranslationFileFormat,
} from "@/lib/translation/file-formats";

import { importTranslationsDialogMessages as messages } from "./import-translations-dialog.messages";
import { translationAsSourceSendsQueryKey } from "./translation-as-source-sent-mark";
import { UploadSimpleIcon } from "@phosphor-icons/react";

const FILE_ACCEPT = getSupportedFileTranslationAccept();
// .xls sources download as .xlsx, so translated workbooks come back in either format.
const OFFICE_FILE_ACCEPT: Record<SupportedOfficeTranslationFileFormat, string> = {
  docx: ".docx",
  xlsx: ".xlsx",
  xls: ".xlsx,.xls",
  pptx: ".pptx",
};

type ImportTranslationsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePath: string;
  targetLocales: readonly string[];
  branch?: string | null;
};

function importApiPath(organizationSlug: string, projectId: string) {
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/translations/import`;
}

export function ImportTranslationsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePath,
  targetLocales,
  branch,
}: ImportTranslationsDialogProps) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [locale, setLocale] = useState<string>(targetLocales[0] ?? "");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const officeFormat = inferSupportedOfficeTranslationFileFormat(sourcePath);

  useEffect(() => {
    if (open) {
      setLocale(targetLocales[0] ?? "");
      setSelectedFile(null);
    }
  }, [open, targetLocales]);

  const importTranslations = useMutation({
    mutationFn: async () => {
      if (!locale) {
        throw new Error(intl.formatMessage(messages.selectLocale));
      }
      if (!selectedFile) {
        throw new Error(intl.formatMessage(messages.chooseFileRequired));
      }
      if (!officeFormat && !inferSupportedFileTranslationFileFormat(sourcePath)) {
        throw new Error(intl.formatMessage(messages.unsupportedFormat));
      }

      const formData = new FormData();
      formData.set("file", selectedFile);
      formData.set("sourcePath", sourcePath);
      formData.set("locale", locale);
      if (branch?.trim()) {
        formData.set("branch", branch.trim());
      }

      const response = await fetch(importApiPath(organizationSlug, projectId), {
        method: "POST",
        body: formData,
      });

      if (!response.ok) {
        throw await readApiResponseError(response, intl.formatMessage(messages.importFailed));
      }
    },
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["project-files", organizationSlug, projectId] }),
        queryClient.invalidateQueries({
          queryKey: ["project-file-detail", organizationSlug, projectId, sourcePath],
        }),
        // Imported translations can change a sent file's mark.
        queryClient.invalidateQueries({
          queryKey: translationAsSourceSendsQueryKey(organizationSlug, projectId),
        }),
      ]);
      toast.success(intl.formatMessage(messages.importSuccess));
      onOpenChange(false);
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.importFailed),
      );
    },
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage
              {...messages.description}
              values={{
                path: <span className="font-mono text-foreground">{sourcePath}</span>,
              }}
            />
          </DialogDescription>
        </DialogHeader>

        {targetLocales.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.noTargetLocales} />
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.targetLocaleLabel} />
              </p>
              <div className="space-y-2">
                {targetLocales.map((targetLocale) => (
                  <label
                    key={targetLocale}
                    className="flex cursor-pointer items-center gap-2 rounded-md border border-border px-3 py-2 text-sm"
                  >
                    <input
                      type="radio"
                      name="import-target-locale"
                      className="size-4 border border-input accent-primary"
                      checked={locale === targetLocale}
                      onChange={() => setLocale(targetLocale)}
                    />
                    <span>{targetLocale}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.translationFileLabel} />
              </p>
              <input
                ref={inputRef}
                type="file"
                accept={officeFormat ? OFFICE_FILE_ACCEPT[officeFormat] : FILE_ACCEPT}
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
                  disabled={importTranslations.isPending}
                >
                  <FormattedMessage {...messages.chooseFile} />
                </Button>
                <span className="min-w-0 truncate font-mono text-xs text-muted-foreground">
                  {selectedFile ? (
                    selectedFile.name
                  ) : (
                    <FormattedMessage {...messages.noFileSelected} />
                  )}
                </span>
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button
            type="button"
            disabled={
              importTranslations.isPending || targetLocales.length === 0 || !locale || !selectedFile
            }
            onClick={() => importTranslations.mutate()}
          >
            {importTranslations.isPending ? (
              <Spinner className="size-4" data-icon="inline-start" />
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
