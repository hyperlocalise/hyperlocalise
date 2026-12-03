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
import { randomUUID } from "node:crypto";

import { and, desc, eq, inArray, sql } from "drizzle-orm";

import {
  withWorkspaceResourceLimit,
  workspaceResourceFeatureIds,
} from "@/lib/billing/workspace-resource-limits";
import { db, schema } from "@/lib/database/client";
import type {
  WorkspaceMigrationFailure,
  WorkspaceMigrationOptions,
  WorkspaceMigrationProgress,
  WorkspaceMigrationResourceKind,
  WorkspaceMigrationStage,
  WorkspaceMigrationStatus,
} from "@/lib/database/schema/workspace-migrations";
import { createStoredFile } from "@/lib/file-storage/records";
import { sourceContentType } from "@/lib/file-storage/source-file-metadata";
import { getFileStorageAdapter } from "@/lib/file-storage/get-file-storage-adapter";
import { createLogger } from "@/lib/log";
import { ensureDefaultNativeProjectMemory } from "@/lib/memory/ensure-default-native-project-memory";
import { err, isErr, ok, type Result } from "@/lib/primitives/result/results";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import {
  DEFAULT_PROJECT_BRANCH_NAME,
  isValidProjectBranchName,
  normalizeProjectBranchName,
} from "@/lib/projects/branches/project-branch-name";
import { uploadSourceFile } from "@/lib/projects/files/source-file-upload-service";
import { insertWithAllocatedProjectIdentifier } from "@/lib/projects/issue-identifier/allocate-issue-identifier";
import { getTmsProvider } from "@/lib/providers/adapters/tms-provider-registry";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type {
  TmsMigrationFile,
  TmsMigrationProjectSummary,
  TmsMigrationScope,
  TmsProjectMigrationSource,
} from "@/lib/providers/contracts/tms-project-migration";
import type { ExternalTmsCredential } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { getActiveOrganizationExternalTmsProviderCredentialRow } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { resolveExternalTmsSecretMaterialForActor } from "@/lib/providers/shared/tms-provider-content";
import { serializeErrorForLog } from "@/lib/serialize-error-for-log";
import { ensureDefaultWorkspaceTeam } from "@/lib/teams/default-workspace-team";
import { inferSupportedTranslationFileFormat } from "@/lib/translation/file-formats";
import type {
  ProjectMigrationEventData,
  ProjectMigrationQueue,
  TranslationFileImportQueue,
} from "@/lib/workflow/types";

const logger = createLogger("workspace-migration");

type ProjectMigrationEvent = ProjectMigrationEventData;

export const MIGRATION_UPLOAD_SURFACE = "migration";
const MIGRATION_HISTORY_LIMIT = 200;

export type MigrationConnectionError =
  | { code: "migration_not_connected" }
  | { code: "migration_unsupported" }
  | { code: "migration_connection_required" }
  | { code: "migration_connection_failed" };

export type MigrationConnection = {
  credential: ExternalTmsCredential;
  providerKind: ExternalTmsProviderKind;
  displayName: string;
  source: TmsProjectMigrationSource;
  secretMaterial: string;
};

export type WorkspaceMigrationView = {
  id: string;
  resourceKind: WorkspaceMigrationResourceKind;
  externalId: string;
  externalName: string;
  targetId: string | null;
  status: WorkspaceMigrationStatus;
  stage: WorkspaceMigrationStage;
  options: WorkspaceMigrationOptions | null;
  progress: WorkspaceMigrationProgress | null;
  failures: WorkspaceMigrationFailure[];
  errorCode: string | null;
  createdAt: string;
  completedAt: string | null;
};

type MigrationRow = typeof schema.workspaceMigrations.$inferSelect;

export function toWorkspaceMigrationView(row: MigrationRow): WorkspaceMigrationView {
  return {
    id: row.id,
    resourceKind: row.resourceKind,
    externalId: row.externalId,
    externalName: row.externalName,
    targetId: row.targetId,
    status: row.status,
    stage: row.stage,
    options: row.options ?? null,
    progress: row.progress ?? null,
    failures: row.failures,
    errorCode: row.errorCode,
    createdAt: row.createdAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
  };
}

/**
 * The workspace's active TMS connection, ready to export with the acting member's access.
 * Some providers issue a token per member, so the member who starts a move is the one whose
 * access the background run uses.
 */
export async function resolveMigrationConnection(input: {
  organizationId: string;
  actorUserId: string | null;
}): Promise<Result<MigrationConnection, MigrationConnectionError>> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(
    input.organizationId,
  );
  if (!credential) return err({ code: "migration_not_connected" });

  const source = getTmsProvider(credential.providerKind).projectMigration();
  if (!source) return err({ code: "migration_unsupported" });

  try {
    const secretMaterial = await resolveExternalTmsSecretMaterialForActor({
      credential,
      organizationId: input.organizationId,
      actorUserId: input.actorUserId,
    });
    return ok({
      credential,
      providerKind: credential.providerKind,
      displayName: credential.displayName,
      source,
      secretMaterial,
    });
  } catch (error) {
    if (error instanceof Error && error.message.endsWith("_user_connection_required")) {
      return err({ code: "migration_connection_required" });
    }
    logger.warn(
      { organizationId: input.organizationId, err: serializeErrorForLog(error) },
      "workspace migration connection could not be resolved",
    );
    return err({ code: "migration_connection_failed" });
  }
}

function scopeFor(
  connection: MigrationConnection,
  organizationId: string,
  externalProjectId: string,
): TmsMigrationScope {
  return {
    organizationId,
    credential: connection.credential,
    secretMaterial: connection.secretMaterial,
    externalProjectId,
  };
}

export type MigrationConnectionSummary = {
  providerKind: ExternalTmsProviderKind;
  displayName: string;
};

export type MigratableProject = TmsMigrationProjectSummary & {
  latestMigration: WorkspaceMigrationView | null;
};

async function latestMigrationsByExternalId(
  organizationId: string,
  providerKind: ExternalTmsProviderKind,
  resourceKind: WorkspaceMigrationResourceKind,
) {
  const rows = await db
    .select()
    .from(schema.workspaceMigrations)
    .where(
      and(
        eq(schema.workspaceMigrations.organizationId, organizationId),
        eq(schema.workspaceMigrations.providerKind, providerKind),
        eq(schema.workspaceMigrations.resourceKind, resourceKind),
      ),
    )
    .orderBy(desc(schema.workspaceMigrations.createdAt));
  const latest = new Map<string, WorkspaceMigrationView>();
  for (const row of rows) {
    if (!latest.has(row.externalId)) latest.set(row.externalId, toWorkspaceMigrationView(row));
  }
  return latest;
}

export async function listMigratableProjects(input: {
  organizationId: string;
  actorUserId: string;
}): Promise<
  Result<
    { connection: MigrationConnectionSummary; projects: MigratableProject[] },
    MigrationConnectionError
  >
> {
  const connection = await resolveMigrationConnection(input);
  if (isErr(connection)) return connection;

  let projects: TmsMigrationProjectSummary[];
  try {
    projects = await connection.value.source.listProjects({
      organizationId: input.organizationId,
      credential: connection.value.credential,
      secretMaterial: connection.value.secretMaterial,
    });
  } catch (error) {
    logger.warn(
      { organizationId: input.organizationId, err: serializeErrorForLog(error) },
      "workspace migration project list failed",
    );
    return err({ code: "migration_connection_failed" });
  }

  const latest = await latestMigrationsByExternalId(
    input.organizationId,
    connection.value.providerKind,
    "project",
  );
  return ok({
    connection: {
      providerKind: connection.value.providerKind,
      displayName: connection.value.displayName,
    },
    projects: projects
      .map((project) => ({
        ...project,
        latestMigration: latest.get(project.externalProjectId) ?? null,
      }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  });
}

export type ProjectMigrationPreview = {
  externalProjectId: string;
  name: string;
  sourceLocale: string | null;
  targetLocales: string[];
  fileCount: number;
  unsupportedFileCount: number;
  branches: string[];
  branchFileCount: number;
};

export function isMigratableFile(file: TmsMigrationFile): boolean {
  return inferSupportedTranslationFileFormat(file.sourcePath) !== null;
}

export async function previewProjectMigration(input: {
  organizationId: string;
  actorUserId: string;
  externalProjectId: string;
}): Promise<
  Result<
    ProjectMigrationPreview,
    MigrationConnectionError | { code: "migration_project_not_found" }
  >
> {
  const connection = await resolveMigrationConnection(input);
  if (isErr(connection)) return connection;
  try {
    const inventory = await connection.value.source.getInventory(
      scopeFor(connection.value, input.organizationId, input.externalProjectId),
    );
    if (!inventory) return err({ code: "migration_project_not_found" });
    const supported = inventory.files.filter(isMigratableFile);
    return ok({
      externalProjectId: inventory.project.externalProjectId,
      name: inventory.project.name,
      sourceLocale: inventory.project.sourceLocale,
      targetLocales: inventory.project.targetLocales,
      fileCount: supported.length,
      unsupportedFileCount: inventory.files.length - supported.length,
      branches: inventory.branches,
      branchFileCount: supported.filter((file) => file.branch !== null).length,
    });
  } catch (error) {
    logger.warn(
      { organizationId: input.organizationId, err: serializeErrorForLog(error) },
      "workspace migration preview failed",
    );
    return err({ code: "migration_connection_failed" });
  }
}

export type StartProjectMigrationsResult = {
  migrations: WorkspaceMigrationView[];
  /** Projects already moving, or that the connection no longer lists. */
  skippedExternalIds: string[];
};

export async function startProjectMigrations(input: {
  organizationId: string;
  actorUserId: string;
  externalProjectIds: string[];
  options: WorkspaceMigrationOptions;
  queue: ProjectMigrationQueue;
}): Promise<Result<StartProjectMigrationsResult, MigrationConnectionError>> {
  const listed = await listMigratableProjects(input);
  if (isErr(listed)) return listed;

  const byId = new Map(
    listed.value.projects.map((project) => [project.externalProjectId, project]),
  );
  const connection = await getActiveOrganizationExternalTmsProviderCredentialRow(
    input.organizationId,
  );
  const migrations: WorkspaceMigrationView[] = [];
  const skippedExternalIds: string[] = [];

  for (const externalId of new Set(input.externalProjectIds)) {
    const project = byId.get(externalId);
    if (!project || !connection) {
      skippedExternalIds.push(externalId);
      continue;
    }
    // The partial unique index refuses a second active move of the same project.
    const [row] = await db
      .insert(schema.workspaceMigrations)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.actorUserId,
        providerCredentialId: connection.id,
        providerKind: listed.value.connection.providerKind,
        resourceKind: "project",
        externalId,
        externalName: project.name,
        options: input.options,
      })
      .onConflictDoNothing()
      .returning();
    if (!row) {
      skippedExternalIds.push(externalId);
      continue;
    }

    try {
      const run = await input.queue.enqueue({
        organizationId: input.organizationId,
        migrationId: row.id,
      });
      const [updated] = await db
        .update(schema.workspaceMigrations)
        .set({ workflowRunId: run.ids[0] ?? null })
        .where(eq(schema.workspaceMigrations.id, row.id))
        .returning();
      migrations.push(toWorkspaceMigrationView(updated ?? row));
    } catch (error) {
      logger.error(
        { migrationId: row.id, err: serializeErrorForLog(error) },
        "workspace migration enqueue failed",
      );
      const failed = await failProjectMigration({
        migrationId: row.id,
        code: "migration_enqueue_failed",
      });
      migrations.push(toWorkspaceMigrationView(failed ?? row));
    }
  }

  return ok({ migrations, skippedExternalIds });
}

/**
 * Records a glossary or translation memory moved through the native TMS import, so the page can
 * show it as moved. The import itself runs (and reports) on the native glossary or memory.
 */
export async function recordLibraryMigration(input: {
  organizationId: string;
  actorUserId: string;
  resourceKind: Exclude<WorkspaceMigrationResourceKind, "project">;
  externalId: string;
  externalName: string;
  targetId: string;
}): Promise<Result<WorkspaceMigrationView, { code: "migration_not_connected" }>> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(
    input.organizationId,
  );
  if (!credential) return err({ code: "migration_not_connected" });
  const now = new Date();
  const [row] = await db
    .insert(schema.workspaceMigrations)
    .values({
      organizationId: input.organizationId,
      createdByUserId: input.actorUserId,
      providerCredentialId: credential.id,
      providerKind: credential.providerKind,
      resourceKind: input.resourceKind,
      externalId: input.externalId,
      externalName: input.externalName,
      targetId: input.targetId,
      status: "succeeded",
      stage: "done",
      startedAt: now,
      completedAt: now,
    })
    .returning();
  if (!row) throw new Error("workspace_migration_record_failed");
  return ok(toWorkspaceMigrationView(row));
}

/**
 * Recent moves for the history list, and the latest move of every resource ever moved, so a
 * resource moved long ago still shows as moved once it drops out of the history.
 */
export async function listWorkspaceMigrations(organizationId: string) {
  const table = schema.workspaceMigrations;
  const [recent, latest] = await Promise.all([
    db
      .select()
      .from(table)
      .where(eq(table.organizationId, organizationId))
      .orderBy(desc(table.createdAt))
      .limit(MIGRATION_HISTORY_LIMIT),
    db
      .selectDistinctOn([table.resourceKind, table.externalId])
      .from(table)
      .where(eq(table.organizationId, organizationId))
      .orderBy(table.resourceKind, table.externalId, desc(table.createdAt)),
  ]);
  return {
    migrations: recent.map(toWorkspaceMigrationView),
    latest: latest.map(toWorkspaceMigrationView),
  };
}

/* ---------------------------------------------------------------------------------------------
 * Background run. Each function below is one durable workflow step. Steps reload the row and
 * re-resolve the connection, so no token or file content is kept in workflow state.
 * ------------------------------------------------------------------------------------------- */

/** A file the run will recreate, with the native branch it lands on (null for main). */
export type ProjectMigrationPlanFile = TmsMigrationFile & { nativeBranch: string | null };

export type ProjectMigrationPlan = {
  projectId: string;
  files: ProjectMigrationPlanFile[];
  locales: string[];
};

async function loadMigration(organizationId: string, migrationId: string) {
  const [row] = await db
    .select()
    .from(schema.workspaceMigrations)
    .where(
      and(
        eq(schema.workspaceMigrations.organizationId, organizationId),
        eq(schema.workspaceMigrations.id, migrationId),
        eq(schema.workspaceMigrations.resourceKind, "project"),
      ),
    )
    .limit(1);
  return row ?? null;
}

function isActive(row: MigrationRow) {
  return row.status === "queued" || row.status === "running";
}

/**
 * Records a failure without throwing: file and locale steps retry on a throw, and a retry after
 * an upload would upload the file twice.
 */
async function appendFailure(migrationId: string, failure: WorkspaceMigrationFailure) {
  try {
    await appendFailureRow(migrationId, failure);
  } catch (error) {
    logger.error(
      { migrationId, err: serializeErrorForLog(error) },
      "workspace migration failure could not be recorded",
    );
  }
}

async function appendFailureRow(migrationId: string, failure: WorkspaceMigrationFailure) {
  await db
    .update(schema.workspaceMigrations)
    .set({
      failures: sql`${schema.workspaceMigrations.failures} || ${JSON.stringify([failure])}::jsonb`,
    })
    .where(eq(schema.workspaceMigrations.id, migrationId));
}

async function incrementProgress(migrationId: string, field: "filesImported" | "translationsDone") {
  const path = `{${field}}`;
  try {
    await incrementProgressRow(migrationId, field, path);
  } catch (error) {
    logger.error(
      { migrationId, err: serializeErrorForLog(error) },
      "workspace migration progress could not be recorded",
    );
  }
}

async function incrementProgressRow(
  migrationId: string,
  field: "filesImported" | "translationsDone",
  path: string,
) {
  await db
    .update(schema.workspaceMigrations)
    .set({
      progress: sql`jsonb_set(coalesce(${schema.workspaceMigrations.progress}, '{}'::jsonb), ${path}::text[], to_jsonb(coalesce((${schema.workspaceMigrations.progress}->>${field})::int, 0) + 1))`,
    })
    .where(eq(schema.workspaceMigrations.id, migrationId));
}

function failureCode(error: unknown): string {
  if (error instanceof Error && /^[a-z0-9_]+$/.test(error.message)) return error.message;
  return "unexpected_error";
}

/**
 * TMS branch names map to native version branches. Names native branches cannot hold are made
 * safe; a TMS branch called like the default branch lands on its own branch, not on main.
 */
export function nativeBranchNames(branches: string[]): Map<string, string> {
  const mapped = new Map<string, string>();
  const taken = new Set<string>([DEFAULT_PROJECT_BRANCH_NAME]);
  branches.forEach((branch, index) => {
    let name = normalizeProjectBranchName(branch)
      .replace(/[^A-Za-z0-9._/-]+/g, "-")
      .replace(/\/{2,}/g, "/")
      .replace(/^[-/]+|[-/]+$/g, "")
      .slice(0, 128);
    if (!isValidProjectBranchName(name)) name = `branch-${index + 1}`;
    let candidate = name;
    for (let suffix = 2; taken.has(candidate); suffix += 1) candidate = `${name}-${suffix}`;
    taken.add(candidate);
    mapped.set(branch, candidate);
  });
  return mapped;
}

export async function failProjectMigration(input: { migrationId: string; code: string }) {
  const [row] = await db
    .update(schema.workspaceMigrations)
    .set({ status: "failed", errorCode: input.code, completedAt: new Date() })
    .where(
      and(
        eq(schema.workspaceMigrations.id, input.migrationId),
        inArray(schema.workspaceMigrations.status, ["queued", "running"]),
      ),
    )
    .returning();
  return row ?? null;
}

/** Creates (or reuses, on retry) the native project and its branches, and lists the files. */
export async function prepareProjectMigration(
  event: ProjectMigrationEvent,
): Promise<ProjectMigrationPlan | null> {
  const row = await loadMigration(event.organizationId, event.migrationId);
  if (!row || !isActive(row)) return null;

  await db
    .update(schema.workspaceMigrations)
    .set({ status: "running", startedAt: row.startedAt ?? new Date() })
    .where(eq(schema.workspaceMigrations.id, row.id));

  const connection = await resolveMigrationConnection({
    organizationId: row.organizationId,
    actorUserId: row.createdByUserId,
  });
  if (isErr(connection)) {
    await failProjectMigration({ migrationId: row.id, code: connection.error.code });
    return null;
  }
  if (connection.value.credential.id !== row.providerCredentialId) {
    await failProjectMigration({ migrationId: row.id, code: "migration_connection_changed" });
    return null;
  }

  const inventory = await connection.value.source.getInventory(
    scopeFor(connection.value, row.organizationId, row.externalId),
  );
  if (!inventory) {
    await failProjectMigration({ migrationId: row.id, code: "migration_project_not_found" });
    return null;
  }

  const options = row.options ?? { translations: "approved", includeBranches: true };
  const unsupported: WorkspaceMigrationFailure[] = [];
  const files = inventory.files.filter((file) => {
    if (file.branch !== null && !options.includeBranches) return false;
    if (isMigratableFile(file)) return true;
    unsupported.push({
      stage: "files",
      sourcePath: file.sourcePath,
      branch: file.branch,
      locale: null,
      code: "unsupported_file_format",
    });
    return false;
  });

  let projectId = row.targetId;
  if (!projectId) {
    const created = await createMigrationProject(row, inventory.project);
    if (isErr(created)) {
      await failProjectMigration({ migrationId: row.id, code: created.error });
      return null;
    }
    projectId = created.value;
  }

  const usedBranches = [
    ...new Set(files.flatMap((file) => (file.branch === null ? [] : [file.branch]))),
  ];
  const branchNames = nativeBranchNames(usedBranches);
  for (const nativeName of branchNames.values()) {
    const existing = await projectBranchService.getByName(projectId, nativeName);
    if (!isErr(existing)) continue;
    const created = await projectBranchService.create({
      organizationId: row.organizationId,
      projectId,
      name: nativeName,
      createdByUserId: row.createdByUserId,
      clone: false,
    });
    if (isErr(created) && created.error !== "branch_name_taken") {
      throw new Error(`migration_branch_${created.error}`);
    }
  }

  const locales = inventory.project.targetLocales.filter(
    (locale) => locale !== inventory.project.sourceLocale,
  );
  const progress: WorkspaceMigrationProgress = {
    filesTotal: files.length,
    filesImported: 0,
    translationsTotal: 0,
    translationsDone: 0,
    locales,
    branches: [...branchNames.values()],
  };
  await db
    .update(schema.workspaceMigrations)
    .set({
      targetId: projectId,
      stage: "files",
      progress,
      // A retried prepare starts the file list over, so its failures start over too.
      failures: unsupported,
    })
    .where(eq(schema.workspaceMigrations.id, row.id));

  return {
    projectId,
    locales,
    files: files.map((file) => ({
      ...file,
      nativeBranch: file.branch === null ? null : (branchNames.get(file.branch) ?? null),
    })),
  };
}

async function createMigrationProject(
  row: MigrationRow,
  project: TmsMigrationProjectSummary,
): Promise<Result<string, "workspace_project_limit" | "workspace_limit_check_failed">> {
  const team = await ensureDefaultWorkspaceTeam(row.organizationId);
  const name = project.name.trim() || row.externalName;
  const created = await withWorkspaceResourceLimit(
    {
      organizationId: row.organizationId,
      featureId: workspaceResourceFeatureIds.projects,
      analyticsSource: "workspace-migration",
    },
    async (tx) =>
      insertWithAllocatedProjectIdentifier({
        organizationId: row.organizationId,
        name,
        database: tx,
        insert: async (identifier, attemptDb) => {
          const [inserted] = await attemptDb
            .insert(schema.projects)
            .values({
              id: `project_${randomUUID()}`,
              organizationId: row.organizationId,
              teamId: team.id,
              createdByUserId: row.createdByUserId,
              updatedByUserId: row.createdByUserId,
              name,
              identifier,
              description: project.description ?? "",
              translationContext: "",
              source: "native",
              sourceLocale: project.sourceLocale,
              targetLocales: project.targetLocales.filter(
                (locale) => locale !== project.sourceLocale,
              ),
              providerMetadata: {
                migratedFrom: {
                  providerKind: row.providerKind,
                  externalProjectId: row.externalId,
                  migrationId: row.id,
                },
              },
            })
            .returning({ id: schema.projects.id, name: schema.projects.name });
          if (!inserted) throw new Error("migration_project_create_failed");
          await ensureDefaultNativeProjectMemory({
            organizationId: row.organizationId,
            projectId: inserted.id,
            projectName: inserted.name,
            createdByUserId: row.createdByUserId,
            database: attemptDb,
          });
          // Saved in the same transaction so a retried step reuses this project.
          await attemptDb
            .update(schema.workspaceMigrations)
            .set({ targetId: inserted.id })
            .where(eq(schema.workspaceMigrations.id, row.id));
          return inserted.id;
        },
      }),
  );
  if (isErr(created)) {
    return err(
      created.error.code === "workspace_resource_limit_reached"
        ? "workspace_project_limit"
        : "workspace_limit_check_failed",
    );
  }
  await projectBranchService.ensureDefaultBranch({
    organizationId: row.organizationId,
    projectId: created.value,
    createdByUserId: row.createdByUserId,
  });
  return ok(created.value);
}

async function loadRunContext(event: ProjectMigrationEvent) {
  const row = await loadMigration(event.organizationId, event.migrationId);
  if (!row || !isActive(row) || !row.targetId) return null;
  const [project] = await db
    .select()
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, row.targetId),
        eq(schema.projects.organizationId, row.organizationId),
      ),
    )
    .limit(1);
  if (!project) {
    // Someone deleted the new project mid-move; stop rather than finish it as moved.
    await failProjectMigration({ migrationId: row.id, code: "migration_project_deleted" });
    return null;
  }
  const connection = await resolveMigrationConnection({
    organizationId: row.organizationId,
    actorUserId: row.createdByUserId,
  });
  if (isErr(connection)) {
    // Thrown before any side effect, so the step retries it; see the step's `maxRetries`.
    throw new Error(connection.error.code);
  }
  return { row, project, connection: connection.value };
}

/** Recreates one source file. Returns the version to wait on, or null when it failed. */
export async function importMigrationSourceFile(
  event: ProjectMigrationEvent & { file: ProjectMigrationPlanFile },
): Promise<string | null> {
  const context = await loadRunContext(event);
  if (!context) return null;
  const { row, project, connection } = context;
  const failure = (code: string): WorkspaceMigrationFailure => ({
    stage: "files",
    sourcePath: event.file.sourcePath,
    branch: event.file.nativeBranch,
    locale: null,
    code,
  });

  try {
    const content = await connection.source.downloadSourceFile(
      scopeFor(connection, row.organizationId, row.externalId),
      event.file,
    );
    // Source ingest is started after the upload returns. Wait for it to be queued, since a
    // step's function can stop as soon as the step returns.
    const deferred: Promise<unknown>[] = [];
    const uploaded = await uploadSourceFile({
      organizationId: row.organizationId,
      project,
      file: {
        filename: event.file.filename,
        contentType: sourceContentType(event.file.sourcePath),
        content,
      },
      sourcePath: event.file.sourcePath,
      branch: event.file.nativeBranch,
      uploadSurface: MIGRATION_UPLOAD_SURFACE,
      uploadedByUserId: row.createdByUserId,
      deferAfterResponse: (task) => {
        deferred.push(task());
      },
    });
    await Promise.allSettled(deferred);
    if (isErr(uploaded) || uploaded.value.destination !== "native") {
      await appendFailure(row.id, failure(isErr(uploaded) ? uploaded.error.code : "not_native"));
      return null;
    }
    await incrementProgress(row.id, "filesImported");
    return uploaded.value.file.sourceFileVersionId;
  } catch (error) {
    logger.warn(
      { migrationId: row.id, err: serializeErrorForLog(error) },
      "workspace migration source file failed",
    );
    await appendFailure(row.id, failure(failureCode(error)));
    return null;
  }
}

/** Versions whose ingest has finished: `ingested` can take translations, the rest cannot. */
export async function readMigrationIngestStates(versionIds: string[]) {
  if (versionIds.length === 0) return { pending: 0, ingested: [] as string[] };
  const rows = await db
    .select({
      id: schema.repositorySourceFileVersions.id,
      state: schema.repositorySourceFileVersions.ingestState,
    })
    .from(schema.repositorySourceFileVersions)
    .where(inArray(schema.repositorySourceFileVersions.id, versionIds));
  return {
    pending: rows.filter((row) => row.state === "pending" || row.state === "ingesting").length,
    ingested: rows.filter((row) => row.state === "ingested").map((row) => row.id),
  };
}

/**
 * Moves the run to its translations stage. Files whose source never finished ingesting are
 * recorded as failures, since their translations have no strings to land on.
 */
export async function startMigrationTranslations(
  event: ProjectMigrationEvent & {
    total: number;
    notIngested: Array<{ file: ProjectMigrationPlanFile; code: string }>;
  },
) {
  const failures: WorkspaceMigrationFailure[] = event.notIngested.map((item) => ({
    stage: "files",
    sourcePath: item.file.sourcePath,
    branch: item.file.nativeBranch,
    locale: null,
    code: item.code,
  }));
  await db
    .update(schema.workspaceMigrations)
    .set({
      stage: "translations",
      progress: sql`jsonb_set(coalesce(${schema.workspaceMigrations.progress}, '{}'::jsonb), '{translationsTotal}', to_jsonb(${event.total}::int))`,
      failures: sql`${schema.workspaceMigrations.failures} || ${JSON.stringify(failures)}::jsonb`,
    })
    .where(eq(schema.workspaceMigrations.id, event.migrationId));
}

/** Exports one file in one locale and hands it to the native translation import. */
export async function importMigrationTranslation(
  event: ProjectMigrationEvent & { file: ProjectMigrationPlanFile; locale: string },
  deps: { importQueue: TranslationFileImportQueue },
): Promise<void> {
  const context = await loadRunContext(event);
  if (!context) return;
  const { row, project, connection } = context;
  const mode = row.options?.translations ?? "approved";

  try {
    const content = await connection.source.downloadTranslationFile(
      scopeFor(connection, row.organizationId, row.externalId),
      event.file,
      event.locale,
      mode,
    );
    if (content) {
      const storedFile = await createStoredFile({
        organizationId: row.organizationId,
        projectId: project.id,
        createdByUserId: row.createdByUserId ?? undefined,
        role: "reference",
        sourceKind: "tms_file",
        filename: event.file.filename,
        contentType: sourceContentType(event.file.sourcePath),
        content,
        metadata: {
          sourcePath: event.file.sourcePath,
          targetLocale: event.locale,
          uploadSurface: MIGRATION_UPLOAD_SURFACE,
          branch: event.file.nativeBranch ?? undefined,
        },
        adapter: getFileStorageAdapter(),
      });
      await deps.importQueue.enqueue({
        organizationId: row.organizationId,
        projectId: project.id,
        storedFileId: storedFile.id,
        sourcePath: event.file.sourcePath,
        targetLocale: event.locale,
        actorUserId: row.createdByUserId,
        branchName: event.file.nativeBranch,
      });
    }
    await incrementProgress(row.id, "translationsDone");
  } catch (error) {
    logger.warn(
      { migrationId: row.id, err: serializeErrorForLog(error) },
      "workspace migration translation failed",
    );
    await appendFailure(row.id, {
      stage: "translations",
      sourcePath: event.file.sourcePath,
      branch: event.file.nativeBranch,
      locale: event.locale,
      code: failureCode(error),
    });
  }
}

export async function finishProjectMigration(event: ProjectMigrationEvent) {
  const row = await loadMigration(event.organizationId, event.migrationId);
  if (!row || !isActive(row)) return;
  await db
    .update(schema.workspaceMigrations)
    .set({
      status: row.failures.length > 0 ? "completed_with_errors" : "succeeded",
      stage: "done",
      completedAt: new Date(),
    })
    .where(
      and(
        eq(schema.workspaceMigrations.id, row.id),
        inArray(schema.workspaceMigrations.status, ["queued", "running"]),
      ),
    );
  logger.info(
    { migrationId: row.id, failures: row.failures.length },
    "workspace migration finished",
  );
}
