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
import { and, eq, notExists, or, type SQL } from "drizzle-orm";

import { isPretranslationApprovalOverrideAllowed } from "@/api/auth/capability-guards";
import { hasCapability } from "@/api/auth/policy";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";
import {
  buildProjectGrantScope,
  grantScopeAllowsAny,
  grantScopeAllowsLocales,
  type ProjectGrantScope,
} from "@/lib/projects/access/project-grant-policy";
import {
  loadProjectGrantEntries,
  type ProjectAccessLevel,
} from "@/lib/projects/access/project-grant-scope";
import { getLatestRepositorySourceFileVersion } from "@/lib/file-storage/records";
import { resolvedProjectBranchName } from "@/lib/projects/branches/project-branch-name";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { IssueSheetService } from "@/lib/projects/issue-sheet/issue-sheet-service";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import {
  importBilingualFile,
  loadProjectImportStoredFile,
  queueTranslationFileImport,
} from "@/lib/projects/files/project-file-imports";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import {
  defaultTranslationImportStatus,
  translationImportStatusSchema,
} from "@/lib/projects/files/translation-file-import-state-schema";
import {
  getRepositorySourceFileImportSettings,
  updateRepositorySourceFileImportSettings,
} from "@/lib/projects/files/source-file-import-settings";
import {
  getRepositorySourceFilePlaceholderSettings,
  updateRepositorySourceFilePlaceholderSettings,
} from "@/lib/projects/files/source-file-message-format";
import {
  getRepositorySourceFileSegmentation,
  updateRepositorySourceFileSegmentation,
} from "@/lib/projects/files/source-file-segmentation";
import { loadProjectOfficeTranslationDownload } from "@/lib/projects/files/office-translation-download";
import { loadProjectPdfTranslationDownload } from "@/lib/projects/files/pdf-translation-download";
import { loadProjectLottieTranslationDownload } from "@/lib/projects/files/lottie-translation-download";
import { loadProjectSourceFormatTranslationDownload } from "@/lib/projects/files/source-format-translation-download";
import { repositorySourceFileSegmentationSettingsSchema } from "@/lib/projects/files/source-file-segmentation-schema";
import { sendTranslationAsSource } from "@/lib/projects/files/translation-as-source";
import {
  enqueueJobFailedActivity,
  enqueueJobRetriedActivity,
  enqueueJobUpdatedActivity,
  enqueueTaskClaimActivity,
  jobUpdatedFields,
} from "@/lib/activity-log/job-automation-events";
import { cancelNativeJob } from "@/lib/projects/jobs/cancel-native-job";
import { createKeyJob } from "@/lib/projects/jobs/create-key-job";
import {
  createWorkflowTaskJob,
  type WorkflowTaskAudienceEntry,
} from "@/lib/projects/jobs/create-workflow-task-job";
import { releaseTaskAndReassign } from "@/lib/projects/jobs/auto-assign-task";
import { claimTask } from "@/lib/projects/jobs/task-audience";
import { STRINGS_IN_ACTIVE_TASK_CODE } from "@/lib/projects/jobs/task-overlap";
import { taskStepOfJob } from "@/lib/projects/jobs/person-task";
import { enqueueFileTranslationJob } from "@/lib/projects/jobs/enqueue-file-translation-job";
import { markTaskDone } from "@/lib/projects/jobs/mark-task-done";
import { updateNativeJob } from "@/lib/projects/jobs/update-native-job";
import {
  isJobManagementRefused,
  jobManagementWhere,
} from "@/lib/projects/jobs/job-management-access";
import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
} from "@/lib/projects/files/translation-import-policy";
import {
  overrideApprovesExactMatches,
  pretranslationOverrideSchema,
} from "@/lib/projects/pretranslation-policy";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import { messageFormatSchema } from "@/lib/i18n/message-format";
import { isErr, type Result } from "@/lib/primitives/result/results";
import { startTranslationQaScan } from "@/lib/qa/run-project-qa-scan";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";
import { updateJobs } from "@/lib/job-change-events/job-writes";
import type {
  JobQueue,
  TranslationFileImportQueue,
  TranslationJobEventData,
  TranslationQaScanQueue,
} from "@/lib/workflow/types";

import type { issueSheetImportBodySchema } from "@/api/routes/project/issue-sheet.schema";
import type { z } from "zod";

type ImportBody = z.infer<typeof issueSheetImportBodySchema>;

export type IrisProjectActionDeps = {
  jobQueue: JobQueue<TranslationJobEventData>;
  qaQueue: TranslationQaScanQueue;
  importQueue: TranslationFileImportQueue;
};

type ActionResult = { status: number; body: Record<string, unknown> };

function fail(
  status: number,
  code: string,
  message: string,
  details?: Record<string, unknown>,
): ActionResult {
  return { status, body: { error: code, message, ...(details ? { details } : {}) } };
}

/** A task that could not be made: a clash with another task is a conflict, naming its jobs. */
function failTaskCreate(error: {
  code: string;
  message: string;
  details?: Record<string, unknown>;
}): ActionResult {
  return fail(
    error.code === STRINGS_IN_ACTIVE_TASK_CODE ? 409 : 400,
    error.code,
    error.message,
    error.details,
  );
}

function ok(body: Record<string, unknown>, status = 200): ActionResult {
  return { status, body: { result: body } };
}

function sourceLocaleOf(project: { sourceLocale: string | null }): string | null {
  const locale = project.sourceLocale?.trim();
  return locale ? locale : null;
}

type NativeProjectRow = typeof schema.projects.$inferSelect;

type AccessibleNativeProject = {
  project: NativeProjectRow;
  role: OrganizationMembershipRole;
  /** Full through the team rule, or limited to project access grants. */
  access: ProjectAccessLevel;
};

function jobAccessWhere(organizationId: string, projectId: string): SQL {
  return and(eq(schema.jobs.organizationId, organizationId), eq(schema.jobs.projectId, projectId))!;
}

async function loadAccessibleNativeProject(
  organizationId: string,
  userId: string,
  projectId: string,
): Promise<AccessibleNativeProject | null> {
  const [membership] = await db
    .select({ role: schema.organizationMemberships.role })
    .from(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.organizationId, organizationId),
        eq(schema.organizationMemberships.userId, userId),
      ),
    )
    .limit(1);
  if (!membership) return null;

  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, projectId),
        eq(schema.projects.organizationId, organizationId),
        eq(schema.projects.source, "native"),
      ),
    )
    .limit(1);
  if (!project) return null;

  if (hasCapability(membership.role, "teams:write")) {
    return { project, role: membership.role, access: { kind: "full" } };
  }

  const [team] = await db
    .select({ id: schema.teams.id })
    .from(schema.teamMemberships)
    .innerJoin(schema.teams, eq(schema.teamMemberships.teamId, schema.teams.id))
    .where(
      and(
        eq(schema.teamMemberships.userId, userId),
        eq(schema.teams.organizationId, organizationId),
        project.teamId
          ? eq(schema.teams.id, project.teamId)
          : eq(schema.teams.slug, DEFAULT_WORKSPACE_TEAM_SLUG),
      ),
    )
    .limit(1);
  if (team) {
    return { project, role: membership.role, access: { kind: "full" } };
  }

  // Not through the team: through project access grants, if any name them.
  const grants = await loadProjectGrantEntries({ organizationId, userId, projectId });
  if (grants.length === 0) return null;
  const scope = buildProjectGrantScope(membership.role, grants);
  if (!grantScopeAllowsAny(scope, "read")) return null;
  return { project, role: membership.role, access: { kind: "grant", scope } };
}

async function jobTargetLocales(organizationId: string, projectId: string, jobId: string) {
  const [job] = await db
    .select({ inputPayload: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(and(jobAccessWhere(organizationId, projectId), eq(schema.jobs.id, jobId)))
    .limit(1);
  const payload = job?.inputPayload;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return [];
  const locales = (payload as Record<string, unknown>).targetLocales;
  return Array.isArray(locales)
    ? locales.filter((locale): locale is string => typeof locale === "string")
    : [];
}

/**
 * What a person reaching the project only through grants may run. Reads need read; finishing
 * a task needs edit on every language of the task; everything else changes the project and
 * needs a manager grant on every language. The person's role is checked by each action too.
 */
async function grantAllowsProjectAction(
  scope: ProjectGrantScope,
  action: string,
  organizationId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Promise<boolean> {
  switch (action) {
    case "download_file": {
      // A translation download is for one language, which the grants must cover.
      const locale = asString(payload.locale);
      return locale
        ? grantScopeAllowsLocales(scope, "read", [locale])
        : grantScopeAllowsAny(scope, "read");
    }
    case "file_settings_get":
      return grantScopeAllowsAny(scope, "read");
    case "job_action": {
      if (asString(payload.action) === "mark_done") {
        const locales = await jobTargetLocales(organizationId, projectId, asString(payload.jobId));
        return grantScopeAllowsLocales(scope, "edit", locales);
      }
      return grantScopeAllowsLocales(scope, "manage", []);
    }
    default:
      return grantScopeAllowsLocales(scope, "manage", []);
  }
}

async function storedFileIdForPath(
  organizationId: string,
  projectId: string,
  sourcePath: string,
  branchName?: string | null,
) {
  const version = await getLatestRepositorySourceFileVersion({
    organizationId,
    projectId,
    sourcePath,
    branchName,
  });
  return version?.storedFileId ?? null;
}

function asString(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export async function runIrisProjectAction(
  action: string,
  payload: Record<string, unknown>,
  deps: IrisProjectActionDeps,
): Promise<ActionResult> {
  const organizationId = asString(payload.organizationId);
  const userId = asString(payload.userId);
  const projectId = asString(payload.projectId);
  if (!organizationId || !userId || !projectId) {
    return fail(400, "invalid_request_body", "organization, user, and project are required");
  }

  switch (action) {
    case "upload_file":
    case "download_file":
    case "import_translations":
    case "import_bilingual":
    case "translate_file":
    case "file_settings_get":
    case "file_settings_patch":
    case "use_translation_as_source":
    case "create_job":
    case "job_action":
    case "qa_start":
    case "import_queries":
    case "queue_source_ingest":
      break;
    default:
      return fail(400, "unknown_project_action", "Unknown project action");
  }

  const accessible = await loadAccessibleNativeProject(organizationId, userId, projectId);
  if (!accessible) return fail(404, "project_not_found", "Project not found");
  const { project, role } = accessible;
  if (
    accessible.access.kind === "grant" &&
    !(await grantAllowsProjectAction(
      accessible.access.scope,
      action,
      organizationId,
      projectId,
      payload,
    ))
  ) {
    return fail(403, "project_grant_forbidden", "Your access to this project does not allow this");
  }

  switch (action) {
    case "upload_file":
      return upload(organizationId, userId, project, payload);
    case "download_file":
      return download(organizationId, projectId, payload);
    case "import_translations":
      return importTranslations(organizationId, userId, project, payload, deps, {
        role,
        access: accessible.access,
      });
    case "import_bilingual":
      return importBilingual(organizationId, userId, project, payload, {
        role,
        access: accessible.access,
      });
    case "translate_file":
      return translateFile(organizationId, userId, project, payload, deps);
    case "file_settings_get":
      return fileSettings(organizationId, userId, projectId, payload, false);
    case "file_settings_patch":
      return fileSettings(organizationId, userId, projectId, payload, true);
    case "use_translation_as_source":
      return useTranslation(organizationId, userId, project, payload);
    case "create_job":
      return createJob(organizationId, userId, project, role, payload, deps);
    case "job_action":
      return jobAction(organizationId, userId, projectId, role, payload, deps);
    case "qa_start":
      return qaStart(organizationId, userId, projectId, deps);
    case "import_queries":
      return importQueries(organizationId, userId, projectId, payload);
    case "queue_source_ingest":
      return queueSourceIngest(organizationId, projectId, payload);
    default:
      return fail(400, "unknown_project_action", "Unknown project action");
  }
}

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Queues the import of a source file version a caller already stored and recorded: the public
 * API service writes an upload to blob storage and the database itself, and the import workflow
 * runs here.
 */
async function queueSourceIngest(
  organizationId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const sourceFileVersionId = asString(payload.sourceFileVersionId);
  if (!uuidPattern.test(sourceFileVersionId)) {
    return fail(400, "invalid_request_body", "A source file version is required");
  }
  const [version] = await db
    .select({
      id: schema.repositorySourceFileVersions.id,
      storedFileId: schema.repositorySourceFileVersions.storedFileId,
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      sourceHash: schema.repositorySourceFileVersions.sourceHash,
    })
    .from(schema.repositorySourceFileVersions)
    .where(
      and(
        eq(schema.repositorySourceFileVersions.id, sourceFileVersionId),
        eq(schema.repositorySourceFileVersions.organizationId, organizationId),
        eq(schema.repositorySourceFileVersions.projectId, projectId),
      ),
    )
    .limit(1);
  if (!version) {
    return fail(404, "source_file_version_not_found", "Source file version not found");
  }
  const queued = await enqueueSourceFileIngestAfterUpload({
    organizationId,
    projectId,
    storedFileId: version.storedFileId,
    sourceFileVersionId: version.id,
    sourcePath: version.sourcePath,
    sourceHash: version.sourceHash,
  });
  return ok({ sourceFileVersionId: version.id, workflowRunIds: queued.workflowRunIds }, 202);
}

async function upload(
  organizationId: string,
  userId: string,
  project: NativeProjectRow,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const sourcePath = asString(payload.sourcePath);
  if (!sourcePath) return fail(400, "invalid_request_body", "File and source path are required");
  // go-svc removes the file it stored when the upload is refused.
  if (!inferSupportedSourceUploadFormat(sourcePath)) {
    return fail(400, "unsupported_translation_source_file", "Unsupported source file", {
      filename: sourcePath,
    });
  }
  const file = await uploadedFileOf(organizationId, project.id, payload);
  if (!file.ok) return file.error;
  const uploaded = await uploadSourceFile({
    organizationId,
    project,
    file: file.value,
    sourcePath,
    branch: typeof payload.branch === "string" ? payload.branch : null,
    sourceHash: asString(payload.sourceHash) || null,
    commitSha: asString(payload.commitSha) || null,
    workflowRunId: asString(payload.workflowRunId) || null,
    uploadSurface: payload.uploadSurface === "files_page" ? "files_page" : "iris",
    keepApprovedTranslations: payload.keepApproved === true || payload.keepApproved === "true",
    deleteMissingKeys: payload.deleteMissingKeys === true,
    uploadedByUserId: userId,
  });
  if (isErr(uploaded)) return fail(400, uploaded.error.code, "Upload failed");
  return ok({ sourcePath, fileId: uploaded.value.file.id, file: uploaded.value.file }, 201);
}

async function download(
  organizationId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const sourcePath = asString(payload.sourcePath);
  const locale = asString(payload.locale);
  if (!sourcePath || !locale)
    return fail(400, "invalid_request_body", "source path and locale are required");
  const office = await loadProjectOfficeTranslationDownload({
    organizationId,
    projectId,
    sourcePath,
    targetLocale: locale,
  });
  if (!isErr(office) && office.value) {
    return ok({
      filename: sourcePath.split("/").pop() ?? "download",
      contentBase64: Buffer.from(office.value.content).toString("base64"),
    });
  }
  const pdf = await loadProjectPdfTranslationDownload({
    organizationId,
    projectId,
    sourcePath,
    targetLocale: locale,
  });
  if (!isErr(pdf) && pdf.value) {
    return ok({
      filename: sourcePath.split("/").pop() ?? "download",
      contentBase64: Buffer.from(pdf.value.content).toString("base64"),
    });
  }
  const source = await loadProjectSourceFormatTranslationDownload({
    organizationId,
    projectId,
    sourcePath,
    targetLocale: locale,
  });
  if (source?.kind === "file") {
    return ok({
      filename: sourcePath.split("/").pop() ?? "download",
      contentBase64: Buffer.from(source.content).toString("base64"),
    });
  }
  const result = await loadProjectTranslationsAsPrefilledEntries({
    organizationId,
    projectId,
    sourcePath,
    targetLocale: locale,
    includeAllSourceKeys: true,
  });
  if (result.loadedKeyCount === 0) {
    return fail(404, "translation_not_found", "No translations found for this locale");
  }
  if (source?.kind === "unavailable") {
    return fail(422, "translation_file_unavailable", TRANSLATION_FILE_UNAVAILABLE_MESSAGE);
  }
  const lottieDownload = await loadProjectLottieTranslationDownload({
    organizationId,
    projectId,
    sourcePath,
    prefilled: result.prefilled,
  });
  if (isErr(lottieDownload)) {
    return fail(
      500,
      "lottie_export_failed",
      "Could not write translations into the Lottie animation.",
    );
  }
  if (lottieDownload.value) {
    const basename = sourcePath.split("/").pop() ?? "download";
    return ok({
      filename: basename,
      contentBase64: Buffer.from(lottieDownload.value.content).toString("base64"),
    });
  }
  return fail(422, "translation_file_unavailable", TRANSLATION_FILE_UNAVAILABLE_MESSAGE);
}

const TRANSLATION_FILE_UNAVAILABLE_MESSAGE =
  "The translations could not be written into this source file. Upload the source file again, then retry.";

async function importTranslations(
  organizationId: string,
  userId: string,
  project: NativeProjectRow,
  payload: Record<string, unknown>,
  deps: IrisProjectActionDeps,
  caller: ImportCaller,
): Promise<ActionResult> {
  const request = importRequestOf(payload, caller);
  if (!request.ok) return request.error;
  const storedFile = await importStoredFileOf(organizationId, project.id, payload);
  if (!storedFile.ok) return storedFile.error;
  const queued = await queueTranslationFileImport({
    organizationId,
    projectId: project.id,
    userId,
    targetLocales: project.targetLocales,
    ...request.value,
    storedFile: storedFile.value,
    queue: deps.importQueue,
  });
  if (isErr(queued)) return fail(queued.error.status, queued.error.code, queued.error.message);
  return ok(
    {
      imported: true,
      sourcePath: queued.value.sourcePath,
      locale: queued.value.locale,
      importStatus: queued.value.importStatus,
      import: queued.value,
    },
    201,
  );
}

async function importBilingual(
  organizationId: string,
  userId: string,
  project: NativeProjectRow,
  payload: Record<string, unknown>,
  caller: ImportCaller,
): Promise<ActionResult> {
  const request = importRequestOf(payload, caller);
  if (!request.ok) return request.error;
  const storedFile = await importStoredFileOf(organizationId, project.id, payload);
  if (!storedFile.ok) return storedFile.error;
  const imported = await importBilingualFile({
    organizationId,
    projectId: project.id,
    userId,
    targetLocales: project.targetLocales,
    ...request.value,
    storedFile: storedFile.value,
  });
  if (isErr(imported)) {
    return fail(imported.error.status, imported.error.code, imported.error.message);
  }
  return ok({ import: imported.value });
}

/** Who imports, for whether they may approve what they import. */
type ImportCaller = Pick<Parameters<typeof canApproveImportedTranslations>[0], "role" | "access">;

function importRequestOf(payload: Record<string, unknown>, caller: ImportCaller) {
  const sourcePath = asString(payload.sourcePath).trim();
  const locale = asString(payload.locale).trim();
  const branch = asString(payload.branch).trim() || null;
  if (!sourcePath || !locale) {
    return {
      ok: false as const,
      error: fail(400, "invalid_request_body", "File, source path, and locale are required"),
    };
  }
  const status = translationImportStatusSchema.safeParse(
    payload.status ?? defaultTranslationImportStatus,
  );
  if (!status.success) {
    return {
      ok: false as const,
      error: fail(
        400,
        "invalid_request_body",
        "status must be approve_changed, approved or needs_review",
      ),
    };
  }
  return {
    ok: true as const,
    value: {
      sourcePath,
      locale,
      branch,
      status: effectiveTranslationImportStatus(
        status.data,
        canApproveImportedTranslations({ ...caller, locale }),
      ),
      protections: {
        allowEqualToSource: payload.allowEqualToSource === true,
        overwriteApproved: payload.overwriteApproved === true,
      },
    },
  };
}

/** The translation file go-svc stored for this import. */
async function importStoredFileOf(
  organizationId: string,
  projectId: string,
  payload: Record<string, unknown>,
) {
  const storedFileId = asString(payload.storedFileId);
  const storedFile = storedFileId
    ? await loadProjectImportStoredFile({ organizationId, projectId, storedFileId })
    : null;
  if (!storedFile) {
    return {
      ok: false as const,
      error: fail(400, "invalid_request_body", "File, source path, and locale are required"),
    };
  }
  return { ok: true as const, value: storedFile };
}

/** The source file go-svc stored for this upload. */
async function uploadedFileOf(
  organizationId: string,
  projectId: string,
  payload: Record<string, unknown>,
) {
  const storedFileId = asString(payload.storedFileId);
  const storedFile = storedFileId
    ? await loadProjectImportStoredFile({ organizationId, projectId, storedFileId })
    : null;
  if (!storedFile || storedFile.role !== "source") {
    return {
      ok: false as const,
      error: fail(400, "invalid_request_body", "File and source path are required"),
    };
  }
  return { ok: true as const, value: { storedFile } };
}

async function translateFile(
  organizationId: string,
  userId: string,
  project: NativeProjectRow,
  payload: Record<string, unknown>,
  deps: IrisProjectActionDeps,
): Promise<ActionResult> {
  const sourceLocale = sourceLocaleOf(project);
  if (!sourceLocale) return fail(400, "invalid_request_body", "Project has no source language");
  const sourcePath = asString(payload.sourcePath);
  const locales = Array.isArray(payload.locales) ? payload.locales.map(String) : [];
  const branchName = asString(payload.branch).trim() || undefined;
  const fileId = await storedFileIdForPath(organizationId, project.id, sourcePath, branchName);
  if (!fileId) return fail(404, "source_file_not_found", "Source file not found");
  const created = await enqueueFileTranslationJob({
    organizationId,
    projectId: project.id,
    createdByUserId: userId,
    sourceFileId: fileId,
    sourceLocale,
    targetLocales: locales,
    assigneeType: "agent",
    jobQueue: deps.jobQueue,
    metadata: payload.forceEmpty === true ? { forceEmpty: "true" } : undefined,
    branchName,
  });
  if (!created.ok) return fail(400, created.code, created.message);
  return ok({ jobId: created.jobId, sourcePath }, 201);
}

async function fileSettings(
  organizationId: string,
  userId: string,
  projectId: string,
  payload: Record<string, unknown>,
  write: boolean,
): Promise<ActionResult> {
  const sourcePath = asString(payload.sourcePath);
  const kind = asString(payload.kind);
  let branchName = resolvedProjectBranchName(asString(payload.branch));
  if (write) {
    await projectBranchService.ensureDefaultBranch({
      organizationId,
      projectId,
      createdByUserId: userId,
    });
    const writable = await projectBranchService.assertWritable({
      projectId,
      branchName: asString(payload.branch),
    });
    if (!writable.ok) {
      if (writable.error === "protected_branch") {
        return fail(409, "protected_branch", "This branch is protected");
      }
      return fail(404, "branch_not_found", "Branch not found");
    }
    branchName = writable.value;
  }
  const scope = { organizationId, projectId, sourcePath, branchName };
  if (kind === "segmentation") {
    if (!write) {
      const record = await getRepositorySourceFileSegmentation(scope);
      if (!record) return fail(404, "source_file_not_found", "Source file not found");
      return ok({ settings: record.segmentation });
    }
    const settings = repositorySourceFileSegmentationSettingsSchema.safeParse(payload.settings);
    if (!settings.success)
      return fail(400, "invalid_request_body", "Invalid segmentation settings");
    const result = await updateRepositorySourceFileSegmentation({
      ...scope,
      settings: settings.data,
    });
    if (!result.ok) return fail(400, result.error, "Could not update segmentation");
    return ok({ settings: result.segmentation ?? payload.settings });
  }
  if (kind === "placeholder") {
    if (!write) {
      const settings = await getRepositorySourceFilePlaceholderSettings(scope);
      return ok({ settings });
    }
    const messageFormat = messageFormatSchema.safeParse(
      (payload.settings as { messageFormat?: unknown } | undefined)?.messageFormat,
    );
    if (!messageFormat.success)
      return fail(400, "invalid_request_body", "messageFormat is required");
    const settings = await updateRepositorySourceFilePlaceholderSettings({
      ...scope,
      messageFormat: messageFormat.data,
    });
    return ok({ settings });
  }
  if (kind === "import") {
    if (!write) {
      const record = await getRepositorySourceFileImportSettings(scope);
      if (!record) return fail(404, "source_file_not_found", "Source file not found");
      return ok({ settings: record.importSettings });
    }
    const result = await updateRepositorySourceFileImportSettings({
      ...scope,
      settings: payload.settings as never,
    });
    if (!result.ok) return fail(400, String(result.error), "Could not update import settings");
    return ok({ settings: result.importSettings });
  }
  return fail(400, "invalid_request_body", "Unknown file settings kind");
}

async function useTranslation(
  organizationId: string,
  userId: string,
  source: NativeProjectRow,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const destination = await loadAccessibleNativeProject(
    organizationId,
    userId,
    asString(payload.destinationProjectId),
  );
  if (!destination) return fail(404, "project_not_found", "Project not found");
  const sent = await sendTranslationAsSource({
    organizationId,
    sourceProject: source,
    destinationProject: destination.project,
    sourcePath: asString(payload.sourcePath),
    locale: asString(payload.locale),
    actorUserId: userId,
    replaceVersionId:
      typeof payload.replaceVersionId === "string" ? payload.replaceVersionId : undefined,
  });
  if (isErr(sent)) return fail(400, sent.error.code, "Could not send the translation as source");
  return ok({ sent: true, sourcePath: asString(payload.sourcePath) });
}

/** Which strings of the picked files a new job takes; `all` makes one job per file. */
const createJobScopeNeeding = {
  untranslated: "translation",
  unapproved: "approval",
} as const;

type CreateJobScope = "all" | keyof typeof createJobScopeNeeding;

function createJobScopeOf(value: unknown): CreateJobScope | null {
  if (value === undefined || value === null || value === "all") return "all";
  return value === "untranslated" || value === "unapproved" ? value : null;
}

function dueAtOf(value: unknown): Date | null | undefined {
  if (value === undefined || value === null || value === "") return undefined;
  if (typeof value !== "string") return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * The app's New job dialog. `scope` `all` makes one job per file; `untranslated` or `unapproved`
 * makes one key job holding just the files' strings still missing a translation or approval.
 * `reviewStep` adds a proofread task after each translation job, waiting until it is done.
 */
async function createJob(
  organizationId: string,
  userId: string,
  project: NativeProjectRow,
  role: OrganizationMembershipRole,
  payload: Record<string, unknown>,
  deps: IrisProjectActionDeps,
): Promise<ActionResult> {
  const sourceLocale = sourceLocaleOf(project);
  if (!sourceLocale) return fail(400, "invalid_request_body", "Project has no source language");
  const files = Array.isArray(payload.fileIds) ? payload.fileIds.map(String) : [];
  const locales = Array.isArray(payload.targetLocales) ? payload.targetLocales.map(String) : [];
  if (files.length === 0) return fail(400, "invalid_request_body", "At least one file is required");
  if (locales.length === 0) {
    return fail(400, "invalid_request_body", "At least one target locale is required");
  }
  const scope = createJobScopeOf(payload.scope);
  if (!scope) return fail(400, "invalid_request_body", "Unknown string scope");
  const dueAt = dueAtOf(payload.dueAt);
  if (dueAt === null) return fail(400, "invalid_request_body", "Invalid due date");
  const kind = payload.kind === "proofread" ? "proofread" : "translation";
  const reviewStep = payload.reviewStep === true && kind === "translation";
  // This job's changes to the project's pre-translation settings, as the jobs route takes them.
  const parsedPretranslation = pretranslationOverrideSchema
    .optional()
    .safeParse(payload.pretranslation ?? undefined);
  if (!parsedPretranslation.success) {
    return fail(
      400,
      "invalid_pretranslation",
      "pretranslation takes memoryThreshold (50 to 100), confirmExactMatches, lockExactMatches, aiFill and strictTerminology",
    );
  }
  const pretranslation = parsedPretranslation.data;
  if (pretranslation && kind === "proofread") {
    return fail(400, "invalid_pretranslation", "A proofread job has no pre-translation");
  }
  if (
    overrideApprovesExactMatches(pretranslation) &&
    !isPretranslationApprovalOverrideAllowed(role)
  ) {
    return fail(
      403,
      "pretranslation_approval_forbidden",
      "Only admins and localization managers can confirm or lock exact memory matches",
    );
  }
  const reviewerUserId = asString(payload.reviewerUserId).trim() || undefined;
  const title = asString(payload.title);
  const description = typeof payload.description === "string" ? payload.description : undefined;
  const assigneeIds = Array.isArray(payload.assigneeUserIds)
    ? payload.assigneeUserIds.map(String)
    : [];
  const branchName = asString(payload.branch).trim() || undefined;
  const metadata: Record<string, string> = { title };
  if (description) metadata.description = description;

  const audience = await taskAudienceOf(payload);
  if (audience && "error" in audience) {
    return fail(400, "invalid_job_assignees", audience.error);
  }
  // The assignees are for the task for people: a proofread task, or the review after AI work.
  if (audience && (scope !== "all" || (kind !== "proofread" && !reviewStep))) {
    return fail(
      400,
      "invalid_job_assignees",
      "Only a proofread task on a file, or its review step, can be given to several people",
    );
  }
  if (audience && (assigneeIds.length > 0 || reviewerUserId)) {
    return fail(400, "invalid_job_assignees", "Give the task an owner or assignees, not both");
  }

  const fileIds: string[] = [];
  for (const sourcePath of files) {
    const fileId =
      sourcePath.includes("/") || sourcePath.includes(".")
        ? await storedFileIdForPath(organizationId, project.id, sourcePath, branchName)
        : sourcePath;
    if (!fileId) return fail(404, "source_file_not_found", "Source file not found");
    fileIds.push(fileId);
  }

  const reviewerWorkosUserId =
    reviewStep && reviewerUserId ? await workosUserId(reviewerUserId) : undefined;
  const jobs: { id: string; title: string }[] = [];

  if (scope !== "all") {
    const needing = createJobScopeNeeding[scope];
    const keysInput = {
      sourceLocale,
      targetLocales: locales,
      sourceFileIds: fileIds,
      metadata,
      ...(branchName ? { branch: branchName } : {}),
    };
    const created = await createKeyJob({
      organizationId,
      projectId: project.id,
      createdByUserId: userId,
      kind,
      ownerUserId: assigneeIds[0] ?? null,
      keysInput: {
        ...keysInput,
        needing,
        // AI translation leaves not-yet-approved text alone unless asked to replace it.
        ...(kind === "translation" && needing === "approval" ? { overwriteUnapproved: true } : {}),
        ...(pretranslation ? { pretranslation } : {}),
      },
      dueAt,
      jobQueue: deps.jobQueue,
    });
    if (isErr(created)) return failTaskCreate(created.error);
    jobs.push({ id: created.value.jobId, title });
    if (reviewStep) {
      // Everything the translation job takes is not approved yet, so this picks the same strings.
      const review = await createKeyJob({
        organizationId,
        projectId: project.id,
        createdByUserId: userId,
        kind: "proofread",
        ownerUserId: reviewerUserId ?? null,
        keysInput: { ...keysInput, needing: "approval" },
        dueAt,
        afterJobId: created.value.jobId,
        jobQueue: deps.jobQueue,
      });
      if (isErr(review)) return failTaskCreate(review.error);
      jobs.push({ id: review.value.jobId, title });
    }
    return ok({ jobs }, 201);
  }

  for (const fileId of fileIds) {
    if (kind === "proofread") {
      const assigneeWorkosUserId = assigneeIds[0] ? await workosUserId(assigneeIds[0]) : undefined;
      const created = await createWorkflowTaskJob({
        organizationId,
        projectId: project.id,
        sourceFileId: fileId,
        sourceLocale,
        targetLocales: locales,
        step: "proofread",
        title,
        ...(assigneeWorkosUserId ? { assigneeWorkosUserId } : {}),
        ...(audience ? { audience } : {}),
        ...(dueAt ? { dueAt } : {}),
        metadata,
        branchName,
      });
      if (isErr(created)) return failTaskCreate(created.error);
      jobs.push({ id: created.value.jobId, title });
      continue;
    }
    const created = await enqueueFileTranslationJob({
      organizationId,
      projectId: project.id,
      createdByUserId: userId,
      sourceFileId: fileId,
      sourceLocale,
      targetLocales: locales,
      assigneeType: assigneeIds[0] ? "user" : "agent",
      ...(assigneeIds[0] ? { ownerUserId: assigneeIds[0] } : {}),
      metadata,
      jobQueue: deps.jobQueue,
      branchName,
      dueAt,
      ...(payload.ignoreTranslationMemory === true ? { ignoreTranslationMemory: true } : {}),
      ...(pretranslation ? { pretranslation } : {}),
    });
    if (!created.ok) return fail(400, created.code, created.message);
    jobs.push({ id: created.jobId, title });
    if (reviewStep) {
      const review = await createWorkflowTaskJob({
        organizationId,
        projectId: project.id,
        sourceFileId: fileId,
        sourceLocale,
        targetLocales: locales,
        step: "proofread",
        title,
        ...(reviewerWorkosUserId ? { assigneeWorkosUserId: reviewerWorkosUserId } : {}),
        // A review given to several people never goes to whoever did the work before it.
        ...(audience ? { audience, differentReviewer: true } : {}),
        ...(dueAt ? { dueAt } : {}),
        afterJobId: created.jobId,
        metadata,
        branchName,
      });
      if (isErr(review)) return failTaskCreate(review.error);
      jobs.push({ id: review.value.jobId, title });
    }
  }
  return ok({ jobs }, 201);
}

/**
 * The people and teams a task is for, from `assignees` ({ userId } or { teamId }, each with
 * optional `roles`) and `assignment` ({ mode, strategy, claimWithinHours }). Null when there are
 * none.
 */
async function taskAudienceOf(
  payload: Record<string, unknown>,
): Promise<
  NonNullable<Parameters<typeof createWorkflowTaskJob>[0]["audience"]> | { error: string } | null
> {
  const assignment = readObject(payload.assignment);
  if (!Array.isArray(payload.assignees) || payload.assignees.length === 0) {
    return assignment ? { error: "Name the assignees to give the task to" } : null;
  }
  if (payload.assignees.length > 50) {
    return { error: "A task can be given to at most 50 people and teams" };
  }
  const entries: WorkflowTaskAudienceEntry[] = [];
  for (const value of payload.assignees) {
    const assignee = readObject(value);
    const roles = Array.isArray(assignee?.roles)
      ? assignee.roles.filter((role): role is OrganizationMembershipRole =>
          TASK_AUDIENCE_ROLES.includes(role as OrganizationMembershipRole),
        )
      : undefined;
    const userId = asString(assignee?.userId).trim();
    const teamId = asString(assignee?.teamId).trim();
    if (userId && !teamId) {
      const workos = await workosUserId(userId);
      if (!workos) return { error: "Every person must be a member of the workspace" };
      entries.push({ kind: "user", workosUserId: workos, ...(roles?.length ? { roles } : {}) });
    } else if (teamId && !userId) {
      entries.push({ kind: "team", teamId, ...(roles?.length ? { roles } : {}) });
    } else {
      return { error: "Each assignee is a userId or a teamId" };
    }
  }
  const mode = assignment?.mode === "auto" ? "auto" : "claim";
  const strategy =
    assignment?.strategy === "round_robin" || assignment?.strategy === "first"
      ? assignment.strategy
      : "least_busy";
  const claimWithinHours =
    typeof assignment?.claimWithinHours === "number" &&
    Number.isInteger(assignment.claimWithinHours) &&
    assignment.claimWithinHours >= 1 &&
    assignment.claimWithinHours <= MAX_CLAIM_WITHIN_HOURS
      ? assignment.claimWithinHours
      : undefined;
  return {
    mode,
    ...(mode === "auto" ? { strategy } : {}),
    entries,
    excludeWorkosUserIds: [],
    ...(claimWithinHours ? { claimWithinHours } : {}),
  };
}

const TASK_AUDIENCE_ROLES: readonly OrganizationMembershipRole[] = [
  "admin",
  "localization_manager",
  "developer",
  "reviewer",
  "translator",
];
const MAX_CLAIM_WITHIN_HOURS = 24 * 30;

function readObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

async function workosUserId(userId: string): Promise<string | null> {
  const [member] = await db
    .select({ workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return member?.workosUserId ?? null;
}

async function jobAction(
  organizationId: string,
  userId: string,
  projectId: string,
  role: OrganizationMembershipRole,
  payload: Record<string, unknown>,
  deps: IrisProjectActionDeps,
): Promise<ActionResult> {
  const jobId = asString(payload.jobId);
  const action = asString(payload.action);
  const accessWhere = jobAccessWhere(organizationId, projectId);
  // Reassigning, re-dating and cancelling are for managers or the job's creator.
  const manageWhere = and(accessWhere, jobManagementWhere({ role, userId }))!;
  // go-svc forwards these for the signed-in member, as cancelNativeJob logs them.
  const activityActor = {
    actorCredentialId: null,
    actorKind: "user" as const,
    actorUserId: userId,
  };
  if (action === "cancel") {
    const cancelled = await cancelNativeJob({
      organizationId,
      jobId,
      actorUserId: userId,
      accessWhere: manageWhere,
      cascade: payload.cascade === true,
    });
    if (isErr(cancelled)) {
      if (
        cancelled.error.code === "job_not_found" &&
        (await isJobManagementRefused({ role, jobId, accessWhere }))
      ) {
        return fail(403, "forbidden", "Only managers or the job's creator can cancel it");
      }
      return fail(409, cancelled.error.code, "Job action is not available");
    }
    return ok({ id: jobId, action, cancelledLaterJobIds: cancelled.value.laterJobIds });
  }
  if (action === "assign" || action === "due") {
    let ownerWorkosUserId: string | null | undefined;
    if (payload.assigneeUserId === null) ownerWorkosUserId = null;
    if (typeof payload.assigneeUserId === "string") {
      const [member] = await db
        .select({ workosUserId: schema.users.workosUserId })
        .from(schema.users)
        .where(eq(schema.users.id, payload.assigneeUserId))
        .limit(1);
      ownerWorkosUserId = member?.workosUserId ?? null;
    }
    const body = {
      ...(ownerWorkosUserId !== undefined ? { ownerWorkosUserId } : {}),
      ...(action === "due"
        ? { dueAt: payload.dueAt === null ? null : asString(payload.dueAt) }
        : {}),
    };
    const updated = await updateNativeJob({
      organizationId,
      jobId,
      accessWhere: manageWhere,
      body,
      actorUserId: userId,
    });
    if (isErr(updated)) {
      if (
        updated.error.code === "job_not_found" &&
        (await isJobManagementRefused({ role, jobId, accessWhere }))
      ) {
        return fail(403, "forbidden", "Only managers or the job's creator can change it");
      }
      return fail(400, updated.error.code, "Could not update the job");
    }
    const changedFields = jobUpdatedFields(body);
    if (changedFields.length > 0) {
      await enqueueJobUpdatedActivity({
        ...activityActor,
        changedFields,
        jobId: updated.value.id,
        kind: updated.value.kind,
        organizationId,
        projectId: updated.value.projectId,
      });
    }
    return ok({ id: jobId, action });
  }
  if (action === "claim" || action === "release") {
    // The signed-in member claims a task given to people and teams, or gives one they hold back.
    const result: Result<
      { id: string; projectId: string | null; kind: string; inputPayload: unknown },
      { code: string }
    > =
      action === "claim"
        ? await claimTask({ organizationId, jobId, userId })
        : await releaseTaskAndReassign({ organizationId, jobId, userId });
    if (isErr(result)) {
      switch (result.error.code) {
        case "job_not_found":
          return fail(404, "job_not_found", "Job not found");
        case "task_already_claimed":
          return fail(409, "task_already_claimed", "Someone else claimed this task");
        case "not_in_task_audience":
          return fail(
            403,
            "not_in_task_audience",
            "You are not one of the people this task was given to",
          );
        default:
          return fail(409, "job_action_unavailable", "Job action is not available");
      }
    }
    await enqueueTaskClaimActivity({
      ...activityActor,
      action: action === "claim" ? "claimed" : "released",
      jobId: result.value.id,
      kind: result.value.kind,
      organizationId,
      projectId: result.value.projectId,
      taskStep: taskStepOfJob({ ...result.value, assigneeType: "user" }),
    });
    return ok({ id: jobId, action });
  }
  if (action === "mark_done") {
    const done = await markTaskDone({
      organizationId,
      jobId,
      actorUserId: userId,
      actorMayFinishAnyTask: hasCapability(role, "reviews:approve"),
      accessWhere,
      activityActor,
      acknowledgeOpenQueries: payload.acknowledgeOpenQueries === true,
    });
    if (isErr(done)) {
      if (done.error.code === "open_queries") {
        return fail(
          409,
          done.error.code,
          `${done.error.count} open queries remain on this task's languages. Answer them first, or mark it done again with acknowledgeOpenQueries set to true`,
        );
      }
      if (done.error.code === "not_task_assignee") {
        return fail(403, done.error.code, "Only the assignee or a reviewer can finish this task");
      }
      if (done.error.code === "qa_must_fix_findings") {
        return fail(
          409,
          done.error.code,
          `Fix the ${done.error.count} open must-fix QA findings before marking this task done`,
        );
      }
      return fail(409, done.error.code, "Job action is not available");
    }
    return ok({ id: jobId, action });
  }
  if (action === "mark_failed") {
    const [failed] = await updateJobs(db, {
      set: { status: "failed", completedAt: new Date(), lastError: "Marked failed" },
      where: and(
        eq(schema.jobs.id, jobId),
        accessWhere,
        eq(schema.jobs.assigneeType, "agent"),
        or(
          eq(schema.jobs.status, "queued"),
          eq(schema.jobs.status, "running"),
          eq(schema.jobs.status, "waiting_for_review"),
        ),
        notExists(
          db
            .select({ jobId: schema.externalJobDetails.jobId })
            .from(schema.externalJobDetails)
            .where(eq(schema.externalJobDetails.jobId, schema.jobs.id)),
        ),
      ),
      returning: { id: schema.jobs.id, kind: schema.jobs.kind },
    });
    if (!failed) {
      const [existing] = await db
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(and(eq(schema.jobs.id, jobId), accessWhere))
        .limit(1);
      return existing
        ? fail(409, "job_action_unavailable", "Job action is not available")
        : fail(404, "job_not_found", "Job not found");
    }
    await enqueueJobFailedActivity({
      ...activityActor,
      errorCode: "manual_failure",
      jobId: failed.id,
      kind: failed.kind,
      organizationId,
      projectId,
      status: "failed",
    });
    return ok({ id: jobId, action });
  }
  if (action === "retry") {
    const [retried] = await updateJobs(db, {
      set: { status: "queued", lastError: null, completedAt: null, workflowRunId: null },
      where: and(
        eq(schema.jobs.id, jobId),
        accessWhere,
        eq(schema.jobs.kind, "translation"),
        or(eq(schema.jobs.status, "queued"), eq(schema.jobs.status, "failed")),
      ),
      returning: { id: schema.jobs.id },
    });
    if (!retried) {
      const [existing] = await db
        .select({ id: schema.jobs.id })
        .from(schema.jobs)
        .where(and(eq(schema.jobs.id, jobId), accessWhere))
        .limit(1);
      return existing
        ? fail(409, "job_action_unavailable", "Job action is not available")
        : fail(404, "job_not_found", "Job not found");
    }
    await enqueueJobRetriedActivity({
      ...activityActor,
      jobId: retried.id,
      kind: "translation",
      organizationId,
      projectId,
      status: "queued",
    });
    await deps.jobQueue.enqueue({
      kind: "translation",
      jobId,
      projectId,
      type: "file",
    });
    return ok({ id: jobId, action });
  }
  return fail(400, "invalid_request_body", "Unknown job action");
}

async function qaStart(
  organizationId: string,
  userId: string,
  projectId: string,
  deps: IrisProjectActionDeps,
): Promise<ActionResult> {
  const started = await startTranslationQaScan({
    organizationId,
    projectId,
    trigger: "manual",
    source: "agent",
    createdByUserId: userId,
    queue: deps.qaQueue,
  });
  if (!started.ok) {
    const status = started.code === "scan_in_progress" ? 409 : 400;
    return fail(status, started.code, "Could not start the QA scan");
  }
  return ok({ run: { id: started.runId, status: "queued" } }, 201);
}

async function importQueries(
  organizationId: string,
  userId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const service = new IssueSheetService();
  const result = await service.importFromCsv({
    organizationId,
    projectId,
    actorUserId: userId,
    body: {
      content: asString(payload.content),
      dryRun: payload.dryRun === true,
      mapping: payload.mapping as ImportBody["mapping"],
    },
  });
  return ok({ import: result }, result.dryRun ? 200 : 201);
}
