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
import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorQueueFile,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { TmsStringAction, TmsStringActionRequest } from "@/lib/go-svc/go-svc-tms-api";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  CAT_ALL_FILES_FILENAME,
  CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
} from "@/lib/projects/content-editor-all-files";
import type { ContentEditorCatLabel } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";
import type { ProjectFileContentEditorPaginationInput } from "@/lib/projects/content-editor/project-file-content-editor-pagination";
import { getActiveOrganizationExternalTmsProviderCredentialRow } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import type { TmsProviderLiveFile } from "@/lib/providers/jobs/tms-provider-live";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";

/**
 * The strings of a connected TMS project, for the content editor. go-svc talks to the TMS; the
 * callers check access.
 */

type TmsStringResult<T> = Promise<Result<T, TmsProviderLiveError>>;

type ActorOptions = { actorUserId?: string | null };

type StringFile = {
  externalResourceId?: string | null;
  resourceType?: "file" | "key";
};

const TMS_FILE_NOT_FOUND_CODE = "tms_file_not_found";
const TMS_STRING_NOT_FOUND_CODE = "cat_segment_not_found";

async function runTmsStringAction<T>(
  organizationId: string,
  action: TmsStringAction,
  fields: Omit<
    TmsStringActionRequest,
    "organizationId" | "providerKind" | "credentialId" | "actorUserId"
  >,
  options?: ActorOptions,
): TmsStringResult<T> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(organizationId);
  if (!credential) {
    return err(new TmsProviderLiveError("no_active_tms_provider", "No external TMS is connected."));
  }

  try {
    return ok(
      await createGoSvcServerClient().tms.runStringAction<T>(action, {
        organizationId,
        providerKind: credential.providerKind,
        credentialId: credential.id,
        actorUserId: options?.actorUserId ?? undefined,
        ...fields,
      }),
    );
  } catch (error) {
    if (error instanceof GoSvcClientError) {
      return err(new TmsProviderLiveError(error.code, error.message));
    }
    throw error;
  }
}

/** One page of a file's strings. Null when the TMS has no such file. */
export async function getTmsProviderLiveCatFile(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  targetLocale: string,
  options: ActorOptions &
    StringFile & {
      canEditTranslations: boolean;
      pagination: ProjectFileContentEditorPaginationInput;
    },
): TmsStringResult<ProjectFileContentEditorQueueFile | null> {
  const result = await runTmsStringAction<
    Omit<ProjectFileContentEditorQueueFile, "canEditTranslations">
  >(
    organizationId,
    "list",
    {
      externalProjectId,
      sourcePath,
      targetLocale,
      externalResourceId: options.externalResourceId ?? undefined,
      resourceType: options.resourceType,
      list: options.pagination,
    },
    options,
  );
  if (isErr(result) && result.error.code === TMS_FILE_NOT_FOUND_CODE) {
    return ok(null);
  }
  return result.map((list) => ({ ...list, canEditTranslations: options.canEditTranslations }));
}

/** One page of strings across a project's files, or across `sourcePaths`. Crowdin only. */
export async function getTmsProviderLiveContentEditorAllFiles(
  organizationId: string,
  externalProjectId: string,
  targetLocale: string,
  options: ActorOptions & {
    canEditTranslations: boolean;
    pagination: ProjectFileContentEditorPaginationInput;
    sourcePaths?: readonly string[] | null;
  },
): TmsStringResult<ProjectFileContentEditorQueueFile> {
  const result = await runTmsStringAction<
    Omit<ProjectFileContentEditorQueueFile, "canEditTranslations" | "sourcePath" | "filename">
  >(
    organizationId,
    "list-project",
    {
      externalProjectId,
      targetLocale,
      sourcePaths: options.sourcePaths ?? undefined,
      list: options.pagination,
    },
    options,
  );
  return result.map((list) => ({
    ...list,
    sourcePath: CONTENT_EDITOR_ALL_FILES_SOURCE_PATH,
    filename: CAT_ALL_FILES_FILENAME,
    canEditTranslations: options.canEditTranslations,
  }));
}

/** A file's text, or its strings when the TMS doesn't let us download it. */
export type TmsProviderLiveSourceFileContent = {
  byteSize: number | null;
  /** Null when the file is too large to show. */
  text: string | null;
  strings?: Array<{
    externalStringId: string;
    key: string;
    sourceText: string;
    context: string | null;
    type: string | null;
  }>;
  truncated?: boolean;
};

/** Null when the TMS has no such file. `content` is null when the TMS doesn't give it. */
export async function readTmsProviderLiveSourceFile(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  options: ActorOptions & StringFile & { includeContent: boolean },
): TmsStringResult<{
  file: Pick<TmsProviderLiveFile, "sourcePath" | "filename" | "uploadedAt" | "provider">;
  content: TmsProviderLiveSourceFileContent | null;
} | null> {
  const result = await runTmsStringAction<{
    file: Pick<TmsProviderLiveFile, "sourcePath" | "filename" | "uploadedAt" | "provider">;
    content: TmsProviderLiveSourceFileContent | null;
  }>(
    organizationId,
    "file",
    {
      externalProjectId,
      sourcePath,
      externalResourceId: options.externalResourceId ?? undefined,
      resourceType: options.resourceType,
      includeContent: options.includeContent,
    },
    options,
  );
  if (isErr(result) && result.error.code === TMS_FILE_NOT_FOUND_CODE) {
    return ok(null);
  }
  return result;
}

/** The labels strings can be filtered by; only Crowdin has them. */
export async function getTmsProviderLiveCatLabels(
  organizationId: string,
  externalProjectId: string,
  options?: ActorOptions,
): TmsStringResult<ContentEditorCatLabel[]> {
  const result = await runTmsStringAction<{ labels: ContentEditorCatLabel[] }>(
    organizationId,
    "labels",
    { externalProjectId },
    options,
  );
  return result.map(({ labels }) => labels);
}

/** Null when the string has no translation yet. */
export async function getTmsProviderLiveCatSegmentTarget(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  targetLocale: string,
  externalStringId: string,
  options?: ActorOptions & StringFile,
): TmsStringResult<ProjectFileContentEditorTranslation | null | "not_found"> {
  const result = await runTmsStringAction<{
    translation: ProjectFileContentEditorTranslation | null;
  }>(
    organizationId,
    "translation",
    {
      externalProjectId,
      sourcePath,
      targetLocale,
      externalStringId,
      externalResourceId: options?.externalResourceId ?? undefined,
      resourceType: options?.resourceType,
    },
    options,
  );
  if (
    isErr(result) &&
    (result.error.code === TMS_FILE_NOT_FOUND_CODE ||
      result.error.code === TMS_STRING_NOT_FOUND_CODE)
  ) {
    return ok("not_found");
  }
  return result.map(({ translation }) => translation);
}

export async function getTmsProviderLiveCatSegmentComments(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  targetLocale: string,
  externalStringId: string,
  options?: ActorOptions & StringFile,
): TmsStringResult<ProjectFileContentEditorComment[]> {
  const result = await runTmsStringAction<{ comments: ProjectFileContentEditorComment[] }>(
    organizationId,
    "comments",
    {
      externalProjectId,
      sourcePath,
      targetLocale,
      externalStringId,
      externalResourceId: options?.externalResourceId ?? undefined,
      resourceType: options?.resourceType,
    },
    options,
  );
  if (isErr(result) && result.error.code === TMS_FILE_NOT_FOUND_CODE) {
    return ok([]);
  }
  return result.map(({ comments }) => comments);
}

/** Null when the TMS has no such file. `stale_base` when the TMS no longer has `baseText`. */
export async function saveTmsProviderLiveCatTranslation(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  input: {
    targetLocale: string;
    externalStringId: string;
    text: string;
    baseText?: string;
    externalResourceId?: string | null;
  },
  options?: ActorOptions,
): TmsStringResult<ProjectFileContentEditorTranslation | null> {
  const result = await runTmsStringAction<{
    translation: ProjectFileContentEditorTranslation;
  }>(
    organizationId,
    "save-translation",
    {
      externalProjectId,
      sourcePath,
      ...input,
      externalResourceId: input.externalResourceId ?? undefined,
    },
    options,
  );
  if (isErr(result) && result.error.code === TMS_FILE_NOT_FOUND_CODE) {
    return ok(null);
  }
  return result.map(({ translation }) => translation);
}

export async function setTmsProviderLiveCatStringsHidden(
  organizationId: string,
  externalProjectId: string,
  input: {
    externalStringIds: string[];
    isHidden: boolean;
  },
  options?: ActorOptions,
): TmsStringResult<{ updatedCount: number; isHidden: boolean }> {
  const result = await runTmsStringAction<{ updatedCount: number }>(
    organizationId,
    "set-hidden",
    { externalProjectId, ...input },
    options,
  );
  return result.map(({ updatedCount }) => ({ updatedCount, isHidden: input.isHidden }));
}

/** Null when the TMS has no such file. */
export async function saveTmsProviderLiveCatComment(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  input: {
    targetLocale: string;
    externalStringId: string;
    text: string;
    externalResourceId?: string | null;
    type?: "comment" | "issue";
    issueType?: string;
  },
  options?: ActorOptions,
): TmsStringResult<ProjectFileContentEditorComment | null> {
  const { type, externalResourceId, ...fields } = input;
  const result = await runTmsStringAction<{ comment: ProjectFileContentEditorComment }>(
    organizationId,
    "add-comment",
    {
      externalProjectId,
      sourcePath,
      ...fields,
      externalResourceId: externalResourceId ?? undefined,
      commentType: type,
    },
    options,
  );
  if (isErr(result) && result.error.code === TMS_FILE_NOT_FOUND_CODE) {
    return ok(null);
  }
  return result.map(({ comment }) => comment);
}

export async function resolveTmsProviderLiveCatComment(
  organizationId: string,
  externalProjectId: string,
  externalCommentId: string,
  options?: ActorOptions,
): TmsStringResult<ProjectFileContentEditorComment> {
  const result = await runTmsStringAction<{ comment: ProjectFileContentEditorComment }>(
    organizationId,
    "resolve-comment",
    { externalProjectId, externalCommentId },
    options,
  );
  return result.map(({ comment }) => comment);
}
