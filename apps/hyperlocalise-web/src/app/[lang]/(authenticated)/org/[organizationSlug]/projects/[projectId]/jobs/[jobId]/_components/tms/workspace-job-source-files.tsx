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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useRouter } from "next/navigation";
import { useIntl } from "react-intl";

import type { ProjectFileRecord } from "@/api/routes/project/project.schema";
import type { ContentEditorQueueFilter } from "@/packages/content-editor/filtering-strings/queue-filter";
import { jobContentEditorQueueFilterParam } from "@/lib/projects/job-content-editor-routing";
import { isInternalStorageFilename } from "@/lib/projects/jobs/native-job-source-file-display";
import { supportsProviderContentEditorFile } from "@/lib/providers/capabilities/provider-content-editor-capabilities";
import { JobSourceFiles } from "@/packages/jobs/viewing-jobs/job-source-files";
import { jobSourceFilesMessages as messages } from "@/packages/jobs/viewing-jobs/job-source-files.messages";

function stringsHref(input: {
  organizationSlug: string;
  projectId: string;
  encodedJobId: string;
  targetLocale: string;
  sourcePath?: string;
  storedFileId?: string;
  queueFilter?: ContentEditorQueueFilter;
}) {
  const params = new URLSearchParams({
    targetLocale: input.targetLocale,
  });

  if (input.sourcePath) {
    params.set("sourcePath", input.sourcePath);
  }

  if (input.storedFileId) {
    params.set("storedFileId", input.storedFileId);
  }

  if (input.queueFilter && input.queueFilter !== "all") {
    params.set(jobContentEditorQueueFilterParam, input.queueFilter);
  }

  return `/org/${input.organizationSlug}/projects/${encodeURIComponent(input.projectId)}/jobs/${encodeURIComponent(input.encodedJobId)}/strings?${params.toString()}`;
}

function resolveTargetLocale(file: ProjectFileRecord, highlightLocale: string | null) {
  if (file.provider) {
    if (highlightLocale && file.provider.targetLocales?.includes(highlightLocale)) {
      return highlightLocale;
    }

    return file.provider.targetLocales?.[0] ?? highlightLocale;
  }

  return highlightLocale;
}

function canOpenFileInCat(
  file: ProjectFileRecord,
  sourcePath: string,
  encodedJobId: string | null | undefined,
  targetLocale: string | null,
) {
  if (!encodedJobId || !targetLocale) {
    return false;
  }

  const isProviderContentEditorFile = supportsProviderContentEditorFile(file);
  const isNativeContentEditorFile = !file.provider && Boolean(file.storedFileId);

  if (isProviderContentEditorFile) {
    return Boolean(sourcePath);
  }

  return isNativeContentEditorFile;
}

/** `JobSourceFiles`, which knows where each file opens in the editor. */
export function WorkspaceJobSourceFiles({
  organizationSlug,
  projectId,
  encodedJobId,
  files,
  isLoading,
  isError,
  errorMessage,
  emptyMessage,
  highlightLocale = null,
  queueFilter,
}: {
  organizationSlug: string;
  projectId: string;
  encodedJobId?: string | null;
  files: ProjectFileRecord[];
  isLoading?: boolean;
  isError?: boolean;
  errorMessage?: string;
  emptyMessage?: string;
  highlightLocale?: string | null;
  queueFilter?: ContentEditorQueueFilter;
}) {
  const intl = useIntl();
  const router = useRouter();

  const editorHref = (file: ProjectFileRecord, targetLocale: string | null) => {
    if (
      !encodedJobId ||
      !targetLocale ||
      !canOpenFileInCat(file, file.sourcePath, encodedJobId, targetLocale)
    ) {
      return null;
    }
    return stringsHref({
      organizationSlug,
      projectId,
      encodedJobId,
      targetLocale,
      queueFilter,
      ...(supportsProviderContentEditorFile(file)
        ? { sourcePath: file.sourcePath }
        : { storedFileId: file.storedFileId as string }),
    });
  };

  return (
    <JobSourceFiles
      files={files}
      isLoading={isLoading}
      loadError={
        isError ? (errorMessage ?? intl.formatMessage(messages.unableToLoadSourceFiles)) : undefined
      }
      emptyMessage={emptyMessage}
      canOpenEditor={Boolean(encodedJobId)}
      describeFile={(file) => {
        const targetLocale = resolveTargetLocale(file, highlightLocale);
        return {
          name: isInternalStorageFilename(file.sourcePath) ? file.filename : file.sourcePath,
          targetLocale,
          editorHref: editorHref(file, targetLocale),
        };
      }}
      renderLink={(href) => <OrgNavLink href={href} />}
      onOpenEditor={(href, { inNewTab }) => {
        if (inNewTab) window.open(href, "_blank", "noopener");
        else router.push(href);
      }}
    />
  );
}
