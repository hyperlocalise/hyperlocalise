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
import { isWorkspaceOperatorRole } from "@/api/auth/roles";
import { projectFileCatRecommendationBodySchema } from "@/api/routes/project/project.schema";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { createStoredFile } from "@/lib/file-storage/records";
import { DEFAULT_WORKSPACE_TEAM_SLUG } from "@/lib/teams/default-workspace-team-constants";
import {
  buildProjectGrantScope,
  grantScopeAllowsAny,
  grantScopeAllowsLocales,
  type ProjectGrantScope,
} from "@/lib/projects/access/project-grant-policy";
import {
  loadProjectGrantEntries,
  resolveProjectAccessLevel,
  type ProjectAccessLevel,
} from "@/lib/projects/access/project-grant-scope";
import {
  importBilingualFile,
  loadProjectImportStoredFile,
} from "@/lib/projects/files/project-file-imports";
import {
  publicTranslationAsSourceFailure,
  uploadPublicSourceFileToProvider,
} from "@/lib/projects/files/public-file-actions";
import { enqueueSourceFileIngestAfterUpload } from "@/lib/projects/files/source-file-ingest";
import {
  defaultTranslationImportStatus,
  translationImportStatusSchema,
} from "@/lib/projects/files/translation-file-import-state-schema";
import { buildTranslationAsSource } from "@/lib/projects/files/translation-as-source";
import { TRANSLATION_AS_SOURCE_UPLOAD_SURFACE } from "@/lib/projects/files/translation-as-source-support";
import {
  canApproveImportedTranslations,
  effectiveTranslationImportStatus,
  OVERWRITE_APPROVED_FORBIDDEN,
  overwriteApprovedForbiddenMessage,
} from "@/lib/projects/files/translation-import-policy";
import {
  createTranslationBuild,
  deleteFile,
  downloadFile,
  grantAllowsTranslationBuild,
  moveFile,
  readTranslationBuild,
  readTranslationBuildArchive,
} from "@/lib/projects/iris-file-actions";
import { asString, fail, ok, type ActionResult } from "@/lib/projects/iris-action-result";
import { estimateJobs, pinJobModel, readJobModels } from "@/lib/projects/iris-job-model-actions";
import { readRepositories, saveRepositories } from "@/lib/projects/iris-repository-actions";
import {
  isIrisSyncAction,
  runIrisSyncAction,
  syncActionOnlyReads,
  type IrisSyncActionDeps,
} from "@/lib/projects/iris-sync-actions";
import {
  isTranslationSourceAction,
  readTranslationSource,
} from "@/lib/projects/iris-translation-source-actions";
import type { TranslationBuildQueue } from "@/lib/workflow/types";
import { isErr } from "@/lib/primitives/result/results";
import { generateContentEditorAiRecommendation } from "@/lib/translation/content-editor-core";
import type { ContentEditorAiRecommendationError } from "@/lib/translation/domain";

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
    // The owning team may be limited to some languages: then it reaches the project in part.
    const access = await resolveProjectAccessLevel({
      organizationId,
      userId,
      projectId,
      workspaceRole: membership.role,
      organizationWide: false,
    });
    return { project, role: membership.role, access };
  }

  // Not through the team: through project access grants, if any name them.
  const grants = await loadProjectGrantEntries({ organizationId, userId, projectId });
  if (grants.length === 0) return null;
  const scope = buildProjectGrantScope(membership.role, grants);
  if (!grantScopeAllowsAny(scope, "read")) return null;
  return { project, role: membership.role, access: { kind: "grant", scope } };
}

/**
 * What a person reaching the project in part (through grants, or an owning team limited to some
 * languages) may run. Downloads need read, and imports and suggestions need edit, on the file's language;
 * everything else changes the project and needs a manager grant on every language. The person's role is checked by each action too.
 */
function grantAllowsProjectAction(
  scope: ProjectGrantScope,
  action: string,
  payload: Record<string, unknown>,
): boolean {
  switch (action) {
    case "translation_build_create":
      return grantAllowsTranslationBuild(scope, payload);
    // Someone limited to some languages only sees the builds they started.
    case "translation_build_get":
    case "translation_build_archive":
      return grantScopeAllowsAny(scope, "read");
    case "download_file": {
      // A pseudo-translation has only source text, which everyone who can read a language can read.
      if (payload.pseudo === true) return grantScopeAllowsAny(scope, "read");
      // A translation download is for one language, which the grants must cover.
      const locale = asString(payload.locale);
      return locale
        ? grantScopeAllowsLocales(scope, "read", [locale])
        : grantScopeAllowsAny(scope, "read");
    }
    case "import_bilingual": {
      // Imported translations land in one language, which the access must let them edit.
      const locale = asString(payload.locale).trim();
      return locale ? grantScopeAllowsLocales(scope, "edit", [locale]) : false;
    }
    case "editor_suggestion": {
      const locale = asString(payload.targetLocale).trim();
      return locale ? grantScopeAllowsLocales(scope, "edit", [locale]) : false;
    }
    // go-svc lets in only people of the project's own teams, who may be limited to some languages.
    case "content_sync_get":
    case "content_sync_sources":
    case "repositories_get":
    case "translation_source_destinations":
    case "translation_source_destination_file":
    case "translation_source_sent":
    case "translation_source_received":
      return grantScopeAllowsAny(scope, "read");
    default:
      return grantScopeAllowsLocales(scope, "manage", []);
  }
}

export type IrisProjectActionDeps = {
  translationBuildQueue: TranslationBuildQueue;
} & IrisSyncActionDeps;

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

  // A project of another TMS: go-svc checked the credential and the project, and stored the file.
  if (action === "tms_source_upload") {
    return uploadPublicSourceFileToProvider({ organizationId, userId, projectId, payload });
  }

  switch (action) {
    case "download_file":
    case "import_bilingual":
    case "translation_as_source_build":
    case "queue_source_ingest":
    case "editor_suggestion":
    case "translation_build_create":
    case "translation_build_get":
    case "translation_build_archive":
    case "delete_file":
    case "move_file":
    case "repositories_get":
    case "repositories_save":
    case "job_models_get":
    case "job_cost_estimate":
    case "job_model_pin":
      break;
    default:
      if (!isIrisSyncAction(action) && !isTranslationSourceAction(action)) {
        return fail(400, "unknown_project_action", "Unknown project action");
      }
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

  // go-svc refuses this first; checked here too, as the grant above is.
  if (action === "import_bilingual" && !hasCapability(role, "translations:import")) {
    return fail(403, "forbidden", "Your role cannot import translations.");
  }

  if (
    (action === "delete_file" || action === "move_file") &&
    !hasCapability(role, "projects:write")
  ) {
    return fail(403, "forbidden", "Your role cannot change the files of this project.");
  }

  if (action === "repositories_save" && !hasCapability(role, "projects:write")) {
    return fail(403, "forbidden", "Your role cannot change the repositories of this project.");
  }

  if (
    (action === "job_models_get" || action === "job_cost_estimate" || action === "job_model_pin") &&
    !hasCapability(role, "jobs:create")
  ) {
    return fail(403, "forbidden", "Your role cannot create jobs.");
  }

  if (action === "editor_suggestion" && !hasCapability(role, "ai_actions:run")) {
    return fail(403, "forbidden", "Your role cannot ask for suggestions.");
  }

  if (isIrisSyncAction(action)) {
    if (!syncActionOnlyReads(action) && !hasCapability(role, "projects:write")) {
      return fail(403, "forbidden", "Your role cannot change the syncs of this project.");
    }
    return runIrisSyncAction(
      action,
      { project, userId, includeManaged: isWorkspaceOperatorRole(role) },
      payload,
      deps,
    );
  }

  if (isTranslationSourceAction(action)) {
    return readTranslationSource(action, project, payload);
  }

  const caller = {
    project,
    userId,
    scope: accessible.access.kind === "grant" ? accessible.access.scope : null,
  };
  switch (action) {
    case "download_file":
      return downloadFile(caller, payload);
    case "translation_build_create":
      return createTranslationBuild(caller, payload, deps.translationBuildQueue);
    case "translation_build_get":
      return readTranslationBuild(caller, payload);
    case "translation_build_archive":
      return readTranslationBuildArchive(caller, payload);
    case "delete_file":
      return deleteFile(caller, payload);
    case "move_file":
      return moveFile(caller, payload);
    case "job_models_get":
      return readJobModels({ project, role, userId });
    case "job_cost_estimate":
      return estimateJobs({ project, role, userId }, payload);
    case "job_model_pin":
      return pinJobModel({ project, role, userId }, payload);
    case "repositories_get":
      return readRepositories(project);
    case "repositories_save":
      return saveRepositories(caller, payload);
    case "import_bilingual":
      return importBilingual(organizationId, userId, project, payload, {
        role,
        access: accessible.access,
      });
    case "translation_as_source_build":
      return buildTranslation(organizationId, userId, project, payload);
    case "queue_source_ingest":
      return queueSourceIngest(organizationId, projectId, payload);
    case "editor_suggestion":
      return suggestTranslation(organizationId, userId, projectId, payload);
    default:
      return fail(400, "unknown_project_action", "Unknown project action");
  }
}

const SUGGESTION_FAILURE_STATUS: Partial<
  Record<ContentEditorAiRecommendationError["code"], number>
> = {
  ai_disabled: 403,
  ai_features_check_failed: 503,
  ai_features_required: 403,
  ai_credit_exhausted: 402,
};

/** The suggestion the web editor would show for a string, for Iris in a workspace on Lara. */
async function suggestTranslation(
  organizationId: string,
  userId: string,
  projectId: string,
  payload: Record<string, unknown>,
): Promise<ActionResult> {
  const body = projectFileCatRecommendationBodySchema.safeParse(payload);
  if (!body.success) {
    return fail(400, "invalid_request_body", "The string to suggest a translation for is invalid");
  }
  const suggestion = await generateContentEditorAiRecommendation({
    ...body.data,
    projectId,
    organizationId,
    actorUserId: userId,
    filename: body.data.sourcePath.split("/").pop() ?? body.data.sourcePath,
    // Iris only asks for translations of a string, never for rewrites.
    acceptsMachineTranslation: true,
  });
  if (isErr(suggestion)) {
    const { code, message } = suggestion.error;
    return fail(SUGGESTION_FAILURE_STATUS[code] ?? 400, code, message);
  }
  return ok(suggestion.value);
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
  const canApprove = canApproveImportedTranslations({ ...caller, locale });
  const overwriteApproved = payload.overwriteApproved === true;
  // go-svc refuses this first; checked again so no caller can skip it.
  if (overwriteApproved && !canApprove) {
    return {
      ok: false as const,
      error: fail(403, OVERWRITE_APPROVED_FORBIDDEN, overwriteApprovedForbiddenMessage),
    };
  }
  return {
    ok: true as const,
    value: {
      sourcePath,
      locale,
      branch,
      status: effectiveTranslationImportStatus(status.data, canApprove),
      protections: {
        allowEqualToSource: payload.allowEqualToSource === true,
        overwriteApproved,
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

/**
 * Builds a file from approved translations for another project to take as its source, and stores
 * its bytes there. go-svc checks the destination again and records the version, or removes the
 * stored file (`apps/go-svc/project-translation-as-source.go`).
 */
async function buildTranslation(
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
  const built = await buildTranslationAsSource({
    organizationId,
    sourceProject: source,
    destinationProject: destination.project,
    sourcePath: asString(payload.sourcePath),
    locale: asString(payload.locale),
    actorUserId: userId,
    replaceVersionId:
      typeof payload.replaceVersionId === "string" ? payload.replaceVersionId : undefined,
  });
  if (isErr(built)) {
    // The public route answers each refusal with its own status and what the destination holds.
    if (payload.publicErrors === true) {
      return publicTranslationAsSourceFailure({
        organizationId,
        sourceProject: source,
        destinationProjectId: destination.project.id,
        locale: asString(payload.locale),
        sourcePath: asString(payload.sourcePath),
        error: built.error,
        visibleProject: async (projectId) => {
          const visible = await loadAccessibleNativeProject(organizationId, userId, projectId);
          return visible ? { id: visible.project.id, name: visible.project.name } : null;
        },
      });
    }
    return fail(400, built.error.code, "Could not send the translation as source");
  }
  const { file, destinationPath, importSettings, translationSource } = built.value;
  const storedFile = await createStoredFile({
    organizationId,
    projectId: destination.project.id,
    createdByUserId: userId,
    role: "source",
    sourceKind: "repository_file",
    ...file,
    metadata: {
      sourcePath: destinationPath,
      sourceHash: null,
      commitSha: null,
      workflowRunId: null,
      uploadSurface: TRANSLATION_AS_SOURCE_UPLOAD_SURFACE,
      translationSource,
    },
  });
  return ok({
    storedFileId: storedFile.id,
    repositorySourceFileId: built.value.repositorySourceFileId,
    destinationPath,
    importSettings: importSettings ?? null,
    stringCount: built.value.stringCount,
  });
}
