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
import { and, eq } from "drizzle-orm";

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
import { enqueueFileTranslationJob } from "@/lib/projects/jobs/enqueue-file-translation-job";
import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
} from "@/lib/projects/files/translation-import-policy";
import { loadProjectTranslationsAsPrefilledEntries } from "@/lib/projects/translations/project-translation-service";
import { messageFormatSchema } from "@/lib/i18n/message-format";
import { isErr } from "@/lib/primitives/result/results";
import { inferSupportedSourceUploadFormat } from "@/lib/translation/file-formats";
import type {
  JobQueue,
  TranslationFileImportQueue,
  TranslationJobEventData,
} from "@/lib/workflow/types";

export type IrisProjectActionDeps = {
  jobQueue: JobQueue<TranslationJobEventData>;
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

/**
 * What a person reaching the project only through grants may run. Reads need read;
 * everything else changes the project and needs a manager grant on every language. The person's role is checked by each action too.
 */
function grantAllowsProjectAction(
  scope: ProjectGrantScope,
  action: string,
  payload: Record<string, unknown>,
): boolean {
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
    !grantAllowsProjectAction(accessible.access.scope, action, payload)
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
