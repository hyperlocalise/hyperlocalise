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
  ProjectFileContent,
  ProjectFileDetailResponse,
} from "@/api/routes/project/project.schema";
import { sourceContentType } from "@/lib/file-storage/source-file-metadata";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";
import type { TmsJobAction } from "@/lib/go-svc/go-svc-tms-api";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import {
  buildSourceStringsPreviewContent,
  normalizeProjectFileContent,
} from "@/lib/projects/files/project-file-content";
import type {
  TmsProviderLiveFile,
  TmsProviderLiveJobDetail,
} from "@/lib/providers/jobs/tms-provider-live";
import { TmsProviderLiveError } from "@/lib/providers/jobs/tms-provider-live-error";
import {
  readTmsProviderLiveSourceFile,
  type TmsProviderLiveSourceFileContent,
} from "@/lib/providers/jobs/tms-provider-live-strings";
import {
  inferSupportedTranslationFileFormat,
  isImageTranslationFileFormat,
} from "@/lib/translation/file-formats";

/** Jobs and files of a connected TMS, for the server. go-svc talks to the TMS. */

type TmsJobResult<T> = Promise<Result<T, TmsProviderLiveError>>;
type ActorOptions = { actorUserId?: string | null };

/** What go-svc says of a file. It has no source hash or provider metadata. */
export type TmsProviderJobFile = Pick<
  TmsProviderLiveFile,
  "sourcePath" | "filename" | "uploadedAt" | "provider"
>;
export type TmsProviderLiveFileDetail = ProjectFileDetailResponse["file"];

/** The job is gone, or belongs to a TMS that is no longer connected. */
const JOB_NOT_FOUND_CODES = new Set(["job_not_found", "provider_project_unavailable"]);

async function runTmsJobAction<T>(
  organizationId: string,
  action: TmsJobAction,
  jobId: string,
  options?: ActorOptions,
): TmsJobResult<T | null> {
  try {
    return ok(
      await createGoSvcServerClient().tms.runJobAction<T>(action, {
        organizationId,
        jobId,
        actorUserId: options?.actorUserId ?? undefined,
      }),
    );
  } catch (error) {
    if (!(error instanceof GoSvcClientError)) {
      throw error;
    }
    if (JOB_NOT_FOUND_CODES.has(error.code)) {
      return ok(null);
    }
    const code = error.code === "tms_not_connected" ? "no_active_tms_provider" : error.code;
    return err(new TmsProviderLiveError(code, error.message));
  }
}

/** Null when the connected TMS has no such job. */
export async function getTmsProviderLiveJobDetail(
  organizationId: string,
  encodedJobId: string,
  options?: ActorOptions,
): TmsJobResult<TmsProviderLiveJobDetail | null> {
  const result = await runTmsJobAction<{ job: TmsProviderLiveJobDetail }>(
    organizationId,
    "detail",
    encodedJobId,
    options,
  );
  return result.map((body) => body?.job ?? null);
}

/** Null when the connected TMS has no such job. */
export async function listTmsProviderLiveJobFiles(
  organizationId: string,
  encodedJobId: string,
  options?: ActorOptions,
): TmsJobResult<TmsProviderJobFile[] | null> {
  const result = await runTmsJobAction<{ files: TmsProviderJobFile[] }>(
    organizationId,
    "files",
    encodedJobId,
    options,
  );
  return result.map((body) => body?.files ?? null);
}

function toProjectFileContent(
  sourcePath: string,
  content: TmsProviderLiveSourceFileContent | null,
): ProjectFileContent | null {
  const format = inferSupportedTranslationFileFormat(sourcePath);
  if (!content || !format || isImageTranslationFileFormat(format)) {
    return null;
  }
  if (content.strings) {
    return buildSourceStringsPreviewContent({
      entries: content.strings.map((string) => ({
        id: Number(string.externalStringId),
        key: string.key,
        text: string.sourceText,
        type: string.type ?? undefined,
        context: string.context,
      })),
      truncated: content.truncated ?? false,
      note: "Raw source file download was unavailable; this preview is generated from source string metadata.",
    });
  }
  return content.text === null ? null : { text: content.text };
}

function buildFileDetail(
  file: TmsProviderJobFile,
  content: TmsProviderLiveSourceFileContent | null,
): TmsProviderLiveFileDetail {
  const { provider, sourcePath, filename } = file;
  return {
    sourcePath,
    filename,
    provider,
    versions: [
      {
        id: `provider-live:${provider.kind}:${provider.externalProjectId}:${provider.externalResourceId}`,
        origin: "provider",
        sourcePath,
        sourceHash: null,
        revision: provider.revision,
        commitSha: null,
        workflowRunId: null,
        uploadedAt: file.uploadedAt,
        storedFileId: null,
        filename,
        contentType: content
          ? content.strings
            ? "application/json"
            : sourceContentType(sourcePath)
          : null,
        byteSize: content?.byteSize ?? null,
        sha256: null,
        metadata: {},
        content: normalizeProjectFileContent(toProjectFileContent(sourcePath, content)),
      },
    ],
    jobsByLocale: [],
    providerJobsByLocale: [],
  };
}

/** A file of a connected project with its content. Null when the TMS has no such file. */
export async function getTmsProviderLiveFileDetail(
  organizationId: string,
  externalProjectId: string,
  sourcePath: string,
  options?: ActorOptions & {
    externalResourceId?: string | null;
    resourceType?: "file" | "key";
  },
): TmsJobResult<TmsProviderLiveFileDetail | null> {
  const result = await readTmsProviderLiveSourceFile(
    organizationId,
    externalProjectId,
    sourcePath,
    { ...options, includeContent: inferSupportedTranslationFileFormat(sourcePath) !== null },
  );
  return result.map((body) => body && buildFileDetail(body.file, body.content));
}

/** A file of a job with its content. Null when the job doesn't have the file. */
export async function getTmsProviderLiveJobFileDetail(
  organizationId: string,
  encodedJobId: string,
  sourcePath: string,
  options?: ActorOptions,
): TmsJobResult<TmsProviderLiveFileDetail | null> {
  const files = await listTmsProviderLiveJobFiles(organizationId, encodedJobId, options);
  if (isErr(files)) {
    return files;
  }
  const file = files.value?.find((item) => item.sourcePath === sourcePath);
  if (!file) {
    return ok(null);
  }

  const { externalProjectId, externalResourceId, resourceType } = file.provider;
  const result = await readTmsProviderLiveSourceFile(
    organizationId,
    externalProjectId,
    sourcePath,
    {
      ...options,
      externalResourceId,
      resourceType,
      includeContent: inferSupportedTranslationFileFormat(sourcePath) !== null,
    },
  );
  return result.map((body) => buildFileDetail(file, body?.content ?? null));
}
