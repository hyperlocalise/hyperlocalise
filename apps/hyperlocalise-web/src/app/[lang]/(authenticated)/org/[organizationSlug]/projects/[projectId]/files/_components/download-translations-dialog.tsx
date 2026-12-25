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
import { useIntl } from "react-intl";

import { useOptionalUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { readApiResponseError } from "@/lib/api-error";
import type { ProjectDeliveryRequirement } from "@/lib/go-svc/go-svc-client.types";
import {
  startTranslationBuild,
  translationBuildDownloadHref,
  waitForTranslationBuild,
} from "@/lib/projects/files/translation-build-client";
import {
  DownloadTranslationsDialog as DownloadDialog,
  type IncompleteZip,
  type TranslationDownload,
} from "@/packages/files/downloading-files/download-translations-dialog";
import { downloadTranslationsDialogMessages as messages } from "@/packages/files/downloading-files/download-translations-dialog.messages";

import { getStartedDownloadedMark } from "@/packages/workspace/viewing-overview/get-started-marks";
import { DeliveryNeeds } from "@/packages/projects/setting-editor-behavior/delivery-needs";

type DownloadTranslationsDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  projectId: string;
  sourcePaths: readonly string[];
  initialSourcePath: string;
  sourceLocale: string;
  targetLocales: readonly string[];
  /** The files page's branch; the default branch when left out. */
  branch?: string | null;
  /**
   * The project's delivery requirement, once loaded, or `unknown` when it could not be. Above
   * `any` the server leaves out what is not ready whatever is asked, so the dialog says so
   * instead of offering the choice.
   */
  deliveryRequirement?: ProjectDeliveryRequirement | "unknown";
  /** Called once everything downloaded, with the words to show where people started it. */
  onDownloaded?: (label: string) => void;
};

type DownloadTranslationsOptions = {
  branch?: string | null;
  approvedOnly: boolean;
  skipUntranslatedStrings: boolean;
  skipUntranslatedFiles: boolean;
  /** The locale is a pseudo-locale. */
  pseudo?: boolean;
};

function buildDownloadHref(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  locale: string,
  options: DownloadTranslationsOptions,
) {
  const params = new URLSearchParams({ sourcePath, locale });
  if (options.branch) params.set("branch", options.branch);
  if (options.pseudo) params.set("pseudo", "true");
  if (options.approvedOnly) params.set("approvedOnly", "true");
  if (options.skipUntranslatedStrings) params.set("skipUntranslatedStrings", "true");
  if (options.skipUntranslatedFiles) params.set("skipUntranslatedFiles", "true");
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

/** Saves the file at a same-origin URL under the name its response gives. */
async function saveDownload(href: string, fallbackName: string, failedMessage: string) {
  const response = await fetch(href);

  if (!response.ok) {
    throw await readApiResponseError(response, failedMessage);
  }

  const blob = await response.blob();
  const filename = parseDownloadFilename(response.headers.get("Content-Disposition"), fallbackName);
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
}

/** Downloads one file in its own format. */
async function downloadTranslationFile(
  organizationSlug: string,
  projectId: string,
  sourcePath: string,
  locale: string,
  failedMessage: string,
  options: DownloadTranslationsOptions,
): Promise<void> {
  await saveDownload(
    buildDownloadHref(organizationSlug, projectId, sourcePath, locale, options),
    `${sourcePath}-${locale}`,
    failedMessage,
  );
}

export function DownloadTranslationsDialog({
  open,
  onOpenChange,
  organizationSlug,
  projectId,
  sourcePaths,
  initialSourcePath,
  sourceLocale,
  targetLocales,
  branch,
  deliveryRequirement = "any",
  onDownloaded,
}: DownloadTranslationsDialogProps) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const account = useOptionalUserPreferences();
  const clearFailure = failure.clear;
  const [downloading, setDownloading] = useState(false);
  const [incompleteZip, setIncompleteZip] = useState<IncompleteZip | null>(null);

  useEffect(() => {
    if (open) {
      setIncompleteZip(null);
      clearFailure();
    }
  }, [clearFailure, initialSourcePath, open]);

  // The service records a zip of several files, but not a single one.
  const rememberDownload = () => {
    const mark = getStartedDownloadedMark(organizationSlug);
    if (!account || account.isLoading || account.preferences.editorTipsSeen.includes(mark)) return;
    void account
      .update({ editorTipsSeen: [...account.preferences.editorTipsSeen, mark] })
      .catch(() => undefined);
  };

  const download = async ({ sourcePaths: chosenPaths, locale, ...chosen }: TranslationDownload) => {
    clearFailure();
    setDownloading(true);
    const options: DownloadTranslationsOptions = { ...chosen, branch };

    try {
      const [sourcePath] = chosenPaths;
      if (chosenPaths.length === 1 && sourcePath !== undefined && locale !== null) {
        await downloadTranslationFile(
          organizationSlug,
          projectId,
          sourcePath,
          locale,
          intl.formatMessage(messages.downloadFileFailed, { sourcePath }),
          options,
        );
        if (!options.pseudo) rememberDownload();
        onOpenChange(false);
        onDownloaded?.(intl.formatMessage(messages.buildSuccess, { count: 1 }));
        return;
      }

      // Several files, or every locale, are built in the background into one zip.
      const failedMessage = intl.formatMessage(messages.buildFailed);
      const started = await startTranslationBuild({
        organizationSlug,
        projectId,
        locales: locale === null ? undefined : [locale],
        sourcePaths: [...chosenPaths],
        ...options,
        fallbackMessage: failedMessage,
      });
      const build = await waitForTranslationBuild({
        organizationSlug,
        projectId,
        buildId: started.id,
        fallbackMessage: failedMessage,
      });
      if (build.status === "failed") {
        throw new Error(failedMessage);
      }
      if (build.fileCount === 0) {
        failure.show(intl.formatMessage(messages.buildEmpty));
        return;
      }
      await saveDownload(
        translationBuildDownloadHref({ organizationSlug, projectId, buildId: build.id }),
        "translations.zip",
        failedMessage,
      );
      const leftOut = [...build.skipped, ...build.failures];
      if (leftOut.length > 0) {
        setIncompleteZip({ fileCount: build.fileCount, leftOut });
        return;
      }
      onOpenChange(false);
      onDownloaded?.(intl.formatMessage(messages.buildSuccess, { count: build.fileCount }));
    } catch (error) {
      failure.show(intl.formatMessage(messages.downloadFailed), error);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <DownloadDialog
      open={open}
      onOpenChange={onOpenChange}
      sourcePaths={sourcePaths}
      initialSourcePath={initialSourcePath}
      sourceLocale={sourceLocale}
      targetLocales={targetLocales}
      deliveryNeeds={
        deliveryRequirement === "any" || deliveryRequirement === "unknown" ? null : (
          <DeliveryNeeds requirement={deliveryRequirement} />
        )
      }
      deliveryUnknown={deliveryRequirement === "unknown"}
      downloading={downloading}
      failure={failure.notice}
      incompleteZip={incompleteZip}
      onDownload={(chosen) => void download(chosen)}
    />
  );
}
