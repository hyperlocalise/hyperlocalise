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
  TRANSLATION_DOWNLOAD_FALLBACK_HEADER,
  TRANSLATION_DOWNLOAD_JSON_FALLBACK,
} from "@/lib/projects/files/translation-download-fallback";
import { cn } from "@/lib/primitives/cn";

import { downloadTranslationsDialogMessages as messages } from "./download-translations-dialog.messages";
import { DownloadSimpleIcon } from "@phosphor-icons/react";

type DownloadTranslationsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePaths: readonly string[];
  initialSourcePath: string;
  targetLocales: readonly string[];
};

function buildDownloadHref(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  locale: string,
) {
  const params = new URLSearchParams({ sourcePath, locale });
  return `/api/orgs/${encodeURIComponent(organizationSlug)}/projects/${encodeURIComponent(projectId)}/files/translations/download?${params.toString()}`;
}

function parseDownloadFilename(contentDisposition: string | null, fallback: string) {
  if (!contentDisposition) {
    return fallback;
  }

  const utf8Match = contentDisposition.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]);
    } catch {
      return fallback;
    }
  }

  const quotedMatch = contentDisposition.match(/filename="([^"]+)"/i);
  if (quotedMatch?.[1]) {
    return quotedMatch[1];
  }

  return fallback;
}

/** Downloads one file; resolves to whether it came out as JSON instead of its own format. */
async function downloadTranslationFile(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  locale: string,
  failedMessage: string,
): Promise<boolean> {
  const href = buildDownloadHref(organizationSlug, projectId, sourcePath, locale);
  const response = await fetch(href);

  if (!response.ok) {
    throw await readApiResponseError(response, failedMessage);
  }

  const blob = await response.blob();
  const filename = parseDownloadFilename(
    response.headers.get("Content-Disposition"),
    `${sourcePath}-${locale}`,
  );
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = objectUrl;
  anchor.download = filename;
  try {
    document.body.appendChild(anchor);
    anchor.click();
  } finally {
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(objectUrl), 0);
  }
  return (
    response.headers.get(TRANSLATION_DOWNLOAD_FALLBACK_HEADER) ===
    TRANSLATION_DOWNLOAD_JSON_FALLBACK
  );
}

export function DownloadTranslationsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePaths,
  initialSourcePath,
  targetLocales,
}: DownloadTranslationsDialogProps) {
  const intl = useIntl();
  const [locale, setLocale] = useState<string>(targetLocales[0] ?? "");
  const [selectedSourcePaths, setSelectedSourcePaths] = useState<string[]>([]);
  const [isDownloading, setIsDownloading] = useState(false);

  useEffect(() => {
    if (!open) {
      return;
    }

    setLocale(targetLocales[0] ?? "");
    setSelectedSourcePaths(
      sourcePaths.includes(initialSourcePath) ? [initialSourcePath] : sourcePaths.slice(0, 1),
    );
  }, [initialSourcePath, open, sourcePaths, targetLocales]);

  const toggleSourcePath = (sourcePath: string) => {
    setSelectedSourcePaths((current) =>
      current.includes(sourcePath)
        ? current.filter((path) => path !== sourcePath)
        : [...current, sourcePath],
    );
  };

  const handleDownload = async () => {
    if (!locale) {
      toast.error(intl.formatMessage(messages.selectLocale));
      return;
    }

    if (selectedSourcePaths.length === 0) {
      toast.error(intl.formatMessage(messages.selectSourceFile));
      return;
    }

    setIsDownloading(true);

    try {
      const cameAsJsonPaths: string[] = [];
      for (const sourcePath of selectedSourcePaths) {
        const cameAsJson = await downloadTranslationFile(
          organizationSlug,
          projectId,
          sourcePath,
          locale,
          intl.formatMessage(messages.downloadFileFailed, { sourcePath }),
        );
        if (cameAsJson) {
          cameAsJsonPaths.push(sourcePath);
        }
      }

      if (cameAsJsonPaths.length > 0) {
        toast.warning(
          intl.formatMessage(messages.downloadedAsJson, {
            count: cameAsJsonPaths.length,
            files: intl.formatList(cameAsJsonPaths, { type: "conjunction" }),
          }),
        );
      } else {
        toast.success(
          intl.formatMessage(messages.downloadSuccess, { count: selectedSourcePaths.length }),
        );
      }
      onOpenChange(false);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : intl.formatMessage(messages.downloadFailed),
      );
    } finally {
      setIsDownloading(false);
    }
  };

  const hasSourcePaths = sourcePaths.length > 0;
  const canDownload = hasSourcePaths && targetLocales.length > 0 && selectedSourcePaths.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            <FormattedMessage {...messages.title} />
          </DialogTitle>
          <DialogDescription>
            <FormattedMessage {...messages.description} />
          </DialogDescription>
        </DialogHeader>

        {!hasSourcePaths ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.noSourceFiles} />
          </p>
        ) : targetLocales.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            <FormattedMessage {...messages.noTargetLocales} />
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">
                <FormattedMessage {...messages.sourceFilesLabel} />
              </p>
              <div className="max-h-48 space-y-2 overflow-y-auto pr-1">
                {sourcePaths.map((sourcePath) => {
                  const checked = selectedSourcePaths.includes(sourcePath);
                  return (
                    <label
                      key={sourcePath}
                      className={cn(
                        "flex cursor-pointer items-start gap-2 rounded-md border border-border px-3 py-2 text-sm",
                        checked && "border-primary bg-muted/40",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5 size-4 shrink-0 border border-input accent-primary"
                        checked={checked}
                        onChange={() => toggleSourcePath(sourcePath)}
                      />
                      <span className="min-w-0 font-mono text-xs break-all">{sourcePath}</span>
                    </label>
                  );
                })}
              </div>
            </div>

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
                      name="download-target-locale"
                      className="size-4 border border-input accent-primary"
                      checked={locale === targetLocale}
                      onChange={() => setLocale(targetLocale)}
                    />
                    <span>{targetLocale}</span>
                  </label>
                ))}
              </div>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            <FormattedMessage {...messages.cancel} />
          </Button>
          <Button type="button" disabled={!canDownload || isDownloading} onClick={handleDownload}>
            {isDownloading ? (
              <Spinner className="size-4" data-icon="inline-start" />
            ) : (
              <DownloadSimpleIcon data-icon="inline-start" />
            )}
            <FormattedMessage {...messages.download} />
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
