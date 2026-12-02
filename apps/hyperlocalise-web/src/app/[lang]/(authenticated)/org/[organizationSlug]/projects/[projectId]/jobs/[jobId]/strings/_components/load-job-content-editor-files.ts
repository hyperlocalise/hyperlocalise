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
  ProjectFileDetailResponse,
  ProjectFileRecord,
} from "@/api/routes/project/project.schema";
import { apiClient } from "@/lib/api-client-instance";
import { GoSvcClientError, type GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";
import {
  parseProviderJobId,
  parseProviderProjectId,
  resolveEncodedProviderJobId,
} from "@/lib/providers/jobs/tms-provider-resource-id";
import type { TmsProviderLiveFile } from "@/lib/providers/jobs/tms-provider-live";

import type { JobDetailRecord } from "../../_components/job-detail-types";
import {
  nativeJobToProjectFileRecord,
  providerSourceFileToProjectFileRecord,
  tmsLiveFileToProjectFileRecord,
} from "../../_components/tms/job-source-file-mappers";
import { resolveJobContentEditorSelectableTargetLocales } from "./job-content-editor-target-locale";

export const PROJECT_FILES_FETCH_LIMIT = 1_000;

export type JobContentEditorTargetFileLoadResult =
  | {
      status: "found";
      file: ProjectFileRecord;
      /** The file's branch when it is not the default branch. */
      branch?: string | null;
    }
  | { status: "not_found"; reference: string; filename?: string | null }
  | { status: "list_truncated"; reference: string; fetchedCount: number };

function projectFileDetailToRecord(
  file: ProjectFileDetailResponse["file"],
  storedFileId: string | null = null,
): ProjectFileRecord {
  const latestVersion = file.versions[0];

  return {
    origin: file.provider ? "provider" : "repository",
    sourcePath: file.sourcePath,
    sourceHash: latestVersion?.sourceHash ?? null,
    commitSha: latestVersion?.commitSha ?? null,
    workflowRunId: latestVersion?.workflowRunId ?? null,
    uploadedAt: latestVersion?.uploadedAt ?? new Date(0).toISOString(),
    storedFileId: latestVersion?.storedFileId ?? storedFileId,
    metadata: latestVersion?.metadata ?? {},
    filename: file.filename,
    byteSize: latestVersion?.byteSize ?? null,
    provider: file.provider,
    latestJob: null,
  };
}

async function fetchProjectFiles(input: {
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  origin?: "all" | "repository" | "provider";
}) {
  if (parseProviderProjectId(input.projectId)) {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.$get({
      param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
      query: {
        limit: String(PROJECT_FILES_FETCH_LIMIT),
        ...(input.origin ? { origin: input.origin } : {}),
      },
    });

    if (!response.ok) {
      throw new Error(`Failed to load task files (${response.status})`);
    }

    const body = (await response.json()) as { files: ProjectFileRecord[] };
    return body.files;
  }

  try {
    const body = await input.goSvcClient.project.files(input.organizationSlug, input.projectId, {
      limit: PROJECT_FILES_FETCH_LIMIT,
      ...(input.origin ? { origin: input.origin } : {}),
    });
    return body.files as ProjectFileRecord[];
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, "Failed to load task files"), { cause: error });
  }
}

export function resolveJobContentEditorTargetFromStoredFileId(
  files: ProjectFileRecord[],
  storedFileId: string,
): JobContentEditorTargetFileLoadResult {
  const file = files.find((entry) => entry.storedFileId === storedFileId) ?? null;

  if (file) {
    return { status: "found", file };
  }

  if (files.length >= PROJECT_FILES_FETCH_LIMIT) {
    return {
      status: "list_truncated",
      reference: storedFileId,
      fetchedCount: files.length,
    };
  }

  return { status: "not_found", reference: storedFileId };
}

/**
 * The file a native job is on, on its branch, as go-svc resolves it from the upload the job was
 * made for. Null when the job carries no such file.
 */
export function resolveJobContentEditorTargetFromTaskFile(
  job: JobDetailRecord | null,
): JobContentEditorTargetFileLoadResult | null {
  const taskFile = job?.taskFile ?? null;
  const jobFile = job ? nativeJobToProjectFileRecord(job) : null;
  if (!taskFile || !jobFile) {
    return null;
  }

  return {
    status: "found",
    file: { ...jobFile, sourcePath: taskFile.sourcePath },
    branch: taskFile.branch === DEFAULT_PROJECT_BRANCH_NAME ? null : taskFile.branch,
  };
}

/**
 * The project file list holds the latest upload of each file, while a native job keeps the
 * stored file id of the upload it was made for. Once the file is uploaded or synced again, that
 * id is no longer listed, so look the file up by the path the job is on instead.
 */
export function resolveJobContentEditorTargetFromJob(
  files: ProjectFileRecord[],
  storedFileId: string,
  job: JobDetailRecord | null,
): JobContentEditorTargetFileLoadResult {
  const byStoredFileId = resolveJobContentEditorTargetFromStoredFileId(files, storedFileId);
  if (byStoredFileId.status === "found" || !job) {
    return byStoredFileId;
  }

  const jobFile = nativeJobToProjectFileRecord(job);
  const jobSourcePath = job.sourcePath ?? jobFile?.sourcePath ?? null;
  const file = jobSourcePath
    ? (files.find((entry) => !entry.provider && entry.sourcePath === jobSourcePath) ?? null)
    : null;

  if (file) {
    return { status: "found", file };
  }

  if (byStoredFileId.status === "list_truncated") {
    return byStoredFileId;
  }

  return {
    status: "not_found",
    reference: storedFileId,
    filename: jobFile?.filename ?? null,
  };
}

async function fetchNativeJobDetailOrNull(input: {
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  jobId: string;
}) {
  if (parseProviderJobId(input.jobId)) {
    return null;
  }

  try {
    const job = await fetchJobDetail(input.goSvcClient, input.organizationSlug, input.jobId);
    return job.projectId === input.projectId ? job : null;
  } catch {
    return null;
  }
}

export async function loadJobContentEditorTargetFile(input: {
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  jobId?: string | null;
  sourcePath: string | null;
  storedFileId: string | null;
}): Promise<JobContentEditorTargetFileLoadResult> {
  if (input.sourcePath) {
    const response = await apiClient.api.orgs[":organizationSlug"].projects[
      ":projectId"
    ].files.detail.$get({
      param: { organizationSlug: input.organizationSlug, projectId: input.projectId },
      query: { sourcePath: input.sourcePath },
    });

    if (response.ok) {
      const body = (await response.json()) as ProjectFileDetailResponse;
      return {
        status: "found",
        file: projectFileDetailToRecord(body.file, input.storedFileId),
      };
    }

    return { status: "not_found", reference: input.sourcePath };
  }

  if (input.storedFileId) {
    // The job names its own file and branch, so a large project's file list is not needed.
    const job = input.jobId
      ? await fetchNativeJobDetailOrNull({
          goSvcClient: input.goSvcClient,
          organizationSlug: input.organizationSlug,
          projectId: input.projectId,
          jobId: input.jobId,
        })
      : null;
    const taskFileTarget = resolveJobContentEditorTargetFromTaskFile(job);
    if (taskFileTarget) {
      return taskFileTarget;
    }

    const files = await fetchProjectFiles({
      goSvcClient: input.goSvcClient,
      organizationSlug: input.organizationSlug,
      projectId: input.projectId,
    });
    return resolveJobContentEditorTargetFromJob(files, input.storedFileId, job);
  }

  return { status: "not_found", reference: "" };
}

async function fetchTmsProviderLiveJobFiles(input: {
  organizationSlug: string;
  encodedJobId: string;
}) {
  const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs[
    ":encodedJobId"
  ].files.$get({
    param: { organizationSlug: input.organizationSlug, encodedJobId: input.encodedJobId },
  });

  if (!response.ok) {
    throw new Error(`Failed to load task files (${response.status})`);
  }

  const body = (await response.json()) as { files: TmsProviderLiveFile[] };
  return body.files.map(tmsLiveFileToProjectFileRecord);
}

async function fetchJobDetail(goSvcClient: GoSvcClient, organizationSlug: string, jobId: string) {
  try {
    const body = await goSvcClient.job.get<JobDetailRecord>(organizationSlug, jobId);
    return body.job;
  } catch (error) {
    if (!(error instanceof GoSvcClientError) || error.status !== 404) {
      throw error;
    }
  }
  const response = await apiClient.api.orgs[":organizationSlug"].jobs[":jobId"].$get({
    param: { organizationSlug, jobId },
  });

  if (!response.ok) {
    throw new Error(`Failed to load task (${response.status})`);
  }

  const body = (await response.json()) as { job: JobDetailRecord };
  return body.job;
}

export function resolveSyncedProviderTargetLocales(
  job: JobDetailRecord,
  targetLocale: string | null = null,
) {
  if (job.externalTargetLocales && job.externalTargetLocales.length > 0) {
    return [...job.externalTargetLocales];
  }

  return targetLocale ? [targetLocale] : [];
}

export function assertProviderJobBelongsToProject(encodedJobId: string, projectId: string) {
  const parsedJob = parseProviderJobId(encodedJobId);
  if (!parsedJob) {
    return;
  }

  const parsedProject = parseProviderProjectId(projectId);
  const projectMatches = parsedProject
    ? parsedProject.providerKind === parsedJob.providerKind &&
      parsedProject.externalProjectId === parsedJob.externalProjectId
    : parsedJob.externalProjectId === projectId;

  if (!projectMatches) {
    throw new Error("Task does not belong to this project");
  }
}

export function mapSyncedProviderSourceFiles(input: {
  job: JobDetailRecord;
  projectId: string;
  targetLocale?: string | null;
}) {
  if (!input.job.externalProviderKind) {
    return [];
  }

  const encodedProjectId = parseProviderProjectId(input.projectId);
  const externalProjectId = encodedProjectId?.externalProjectId ?? input.projectId;
  const targetLocales = resolveSyncedProviderTargetLocales(input.job, input.targetLocale ?? null);

  return (input.job.providerSourceFiles ?? []).flatMap((file) => {
    const record = providerSourceFileToProjectFileRecord(
      file,
      input.job.externalProviderKind as string,
      externalProjectId,
      targetLocales,
    );
    return record ? [record] : [];
  });
}

export async function loadJobContentEditorSelectableTargetLocales(input: {
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  jobId: string;
}) {
  const parsedJobId = parseProviderJobId(input.jobId);
  if (parsedJobId) {
    const response = await apiClient.api.orgs[":organizationSlug"]["tms-provider"].jobs[
      ":encodedJobId"
    ].$get({
      param: {
        organizationSlug: input.organizationSlug,
        encodedJobId: input.jobId,
      },
    });

    if (!response.ok) {
      return [];
    }

    const body = (await response.json()) as { job: { externalTargetLocales?: string[] } };
    return resolveJobContentEditorSelectableTargetLocales({
      externalTargetLocales: body.job.externalTargetLocales ?? null,
      reviewTargetLocale: null,
      inputPayload: null,
    });
  }

  const job = await fetchJobDetail(input.goSvcClient, input.organizationSlug, input.jobId);
  if (job.projectId !== input.projectId) {
    return [];
  }

  return resolveJobContentEditorSelectableTargetLocales(job);
}

export async function loadJobContentEditorProviderJobFiles(input: {
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  jobId: string;
  targetLocale?: string | null;
  job?: JobDetailRecord;
}) {
  const parsedJobId = parseProviderJobId(input.jobId);
  if (parsedJobId) {
    assertProviderJobBelongsToProject(input.jobId, input.projectId);
    return fetchTmsProviderLiveJobFiles({
      organizationSlug: input.organizationSlug,
      encodedJobId: input.jobId,
    });
  }

  const job =
    input.job ?? (await fetchJobDetail(input.goSvcClient, input.organizationSlug, input.jobId));
  if (job.projectId !== input.projectId) {
    throw new Error("Task does not belong to this project");
  }

  const encodedJobId = resolveEncodedProviderJobId({
    jobId: input.jobId,
    projectId: input.projectId,
    externalProviderKind: job.externalProviderKind,
    externalJobId: job.externalJobId,
    externalTaskId: job.externalTaskId,
  });

  if (encodedJobId) {
    assertProviderJobBelongsToProject(encodedJobId, input.projectId);
    return fetchTmsProviderLiveJobFiles({
      organizationSlug: input.organizationSlug,
      encodedJobId,
    });
  }

  return mapSyncedProviderSourceFiles({
    job,
    projectId: input.projectId,
    targetLocale: input.targetLocale ?? null,
  });
}

export async function loadJobContentEditorJobSourceFiles(input: {
  goSvcClient: GoSvcClient;
  organizationSlug: string;
  projectId: string;
  jobId: string;
  targetLocale?: string | null;
}) {
  if (parseProviderJobId(input.jobId)) {
    return loadJobContentEditorProviderJobFiles(input);
  }

  const job = await fetchJobDetail(input.goSvcClient, input.organizationSlug, input.jobId);
  if (job.projectId !== input.projectId) {
    throw new Error("Task does not belong to this project");
  }

  const providerFiles = await loadJobContentEditorProviderJobFiles({ ...input, job });
  if (providerFiles.length > 0) {
    return providerFiles;
  }

  const nativeFile = nativeJobToProjectFileRecord(job);
  return nativeFile ? [nativeFile] : [];
}
