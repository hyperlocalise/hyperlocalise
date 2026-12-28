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

import { and, desc, eq, isNull } from "drizzle-orm";

import { resolveApiKeyTeamAccessContext } from "@/api/auth/api-key-access";
import { buildAccessibleProjectsWhere } from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import {
  withWorkspaceResourceLimit,
  workspaceResourceFeatureIds,
  type WorkspaceResourceLimitError,
} from "@/lib/billing/workspace-resource-limits";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { ensureDefaultNativeProjectMemory } from "@/lib/memory/ensure-default-native-project-memory";
import { insertWithAllocatedProjectIdentifier } from "@/lib/projects/issue-identifier/allocate-issue-identifier";
import { projectBranchService } from "@/lib/projects/branches/project-branch-service";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { readConnectionKeyState } from "@/lib/security/connection-key-state";
import { generateApiKey, getApiKeyPrefix, hashApiKey } from "@/lib/security/api-keys";
import {
  ensureDefaultWorkspaceTeam,
  ensureTeamMembership,
} from "@/lib/teams/default-workspace-team";

import {
  generateCanvaConnectionToken,
  getCanvaConnectionTokenPrefix,
  hashCanvaConnectionToken,
} from "./connection-token";
import type {
  CanvaConnectionSecretResult,
  CanvaConnectionSession,
  CanvaConnectionSummary,
  CanvaSessionProject,
} from "./types";

type CanvaConnectionRow = typeof schema.canvaConnections.$inferSelect;

const REQUIRED_API_KEY_PERMISSIONS = ["files:read", "files:write", "jobs:read", "jobs:write"];
const CANVA_OAUTH_CONNECTION_NAME = "Canva";
const CANVA_OAUTH_DEFAULT_PROJECT_NAME = "Canva";
const CANVA_OAUTH_DEFAULT_SOURCE_LOCALE = "en-US";
/** Common locales that are left out below: a project can have 50 targets at most. */
const LOCALES_NOT_IN_CANVA_PROJECT: ReadonlySet<string> = new Set([
  CANVA_OAUTH_DEFAULT_SOURCE_LOCALE,
  "bg-BG",
  "ca",
  "et-EE",
  "hr-HR",
  "lt-LT",
  "lv-LV",
  "sk-SK",
  "sl-SI",
  "sr-Latn-RS",
  "sr-RS",
  "sw-KE",
  "ta-IN",
  "te-IN",
]);
/** Common locales for the OAuth-created Canva project. */
export const CANVA_OAUTH_DEFAULT_TARGET_LOCALES = COMMON_LOCALES.filter(
  (locale) => !LOCALES_NOT_IN_CANVA_PROJECT.has(locale),
);

export type EnsureCanvaOauthDefaultProjectError = {
  code: "canva_project_limit";
  error: WorkspaceResourceLimitError;
};

function serializeConnection(connection: CanvaConnectionRow): CanvaConnectionSummary {
  return {
    id: connection.id,
    organizationId: connection.organizationId,
    apiKeyId: connection.apiKeyId,
    projectId: connection.projectId,
    displayName: connection.displayName,
    sourceLocale: connection.sourceLocale,
    targetLocales: connection.targetLocales ?? [],
    canvaBrandId: connection.canvaBrandId,
    connectionTokenPrefix: connection.connectionTokenPrefix,
    enabled: connection.enabled,
    lastUsedAt: connection.lastUsedAt?.toISOString() ?? null,
    createdAt: connection.createdAt.toISOString(),
    updatedAt: connection.updatedAt.toISOString(),
  };
}

export async function assertApiKeyUsableForCanva(input: {
  organizationId: string;
  apiKeyId: string;
}) {
  const [apiKey] = await db
    .select({
      id: schema.organizationApiKeys.id,
      permissions: schema.organizationApiKeys.permissions,
      revokedAt: schema.organizationApiKeys.revokedAt,
    })
    .from(schema.organizationApiKeys)
    .where(
      and(
        eq(schema.organizationApiKeys.id, input.apiKeyId),
        eq(schema.organizationApiKeys.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!apiKey || apiKey.revokedAt) {
    throw new Error("canva_api_key_not_found");
  }

  const missingPermission = REQUIRED_API_KEY_PERMISSIONS.find(
    (permission) => !apiKey.permissions.includes(permission),
  );
  if (missingPermission) {
    throw new Error("canva_api_key_missing_permissions");
  }

  return apiKey;
}

async function loadProjectLocaleSnapshot(input: {
  organizationId: string;
  projectId: string;
}): Promise<{ sourceLocale: string; targetLocales: string[] }> {
  const [project] = await db
    .select({
      id: schema.projects.id,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.id, input.projectId),
        eq(schema.projects.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!project) {
    throw new Error("canva_project_not_found");
  }

  const sourceLocale = project.sourceLocale?.trim();
  if (!sourceLocale) {
    throw new Error("canva_project_source_locale_missing");
  }

  return {
    sourceLocale,
    targetLocales: project.targetLocales ?? [],
  };
}

function serializeSessionProject(project: {
  id: string;
  name: string;
  sourceLocale: string | null;
  targetLocales: string[] | null;
}): CanvaSessionProject {
  return {
    id: project.id,
    name: project.name,
    sourceLocale: project.sourceLocale ?? "",
    targetLocales: project.targetLocales ?? [],
  };
}

/**
 * The access a request from the Canva app has. A sign-in acts for the person who signed in, with
 * the role they have now. A connection token belongs to no one person, so it acts for the person
 * who created the connection's API key.
 */
export async function resolveTeamAccessForCanvaConnection(input: {
  organizationId: string;
  apiKeyId: string;
  userId: string | null;
}): Promise<ApiAuthContext | null> {
  if (input.userId) {
    return resolveApiKeyTeamAccessContext({
      organizationId: input.organizationId,
      createdByUserId: input.userId,
    });
  }

  const [apiKey] = await db
    .select({ createdByUserId: schema.organizationApiKeys.createdByUserId })
    .from(schema.organizationApiKeys)
    .where(
      and(
        eq(schema.organizationApiKeys.id, input.apiKeyId),
        eq(schema.organizationApiKeys.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!apiKey) {
    return null;
  }

  return resolveApiKeyTeamAccessContext({
    organizationId: input.organizationId,
    createdByUserId: apiKey.createdByUserId,
  });
}

async function listCanvaAccessibleProjects(input: {
  organizationId: string;
  apiKeyId: string;
  userId: string | null;
}): Promise<CanvaSessionProject[]> {
  const teamAccess = await resolveTeamAccessForCanvaConnection(input);
  if (!teamAccess) {
    return [];
  }

  const accessWhere = await buildAccessibleProjectsWhere(teamAccess);
  const rows = await db
    .select({
      id: schema.projects.id,
      name: schema.projects.name,
      sourceLocale: schema.projects.sourceLocale,
      targetLocales: schema.projects.targetLocales,
    })
    .from(schema.projects)
    .where(and(accessWhere, eq(schema.projects.source, "native")))
    .orderBy(schema.projects.name);

  return rows.map(serializeSessionProject);
}

export async function getCanvaConnectionSession(input: {
  organizationId: string;
  connectionId: string;
  /** Who signed in from the Canva app. Null for a connection token. */
  userId: string | null;
}): Promise<CanvaConnectionSession> {
  const connection = await getCanvaConnection({
    organizationId: input.organizationId,
    connectionId: input.connectionId,
  });

  const [organization] = await db
    .select({
      id: schema.organizations.id,
      name: schema.organizations.name,
      slug: schema.organizations.slug,
    })
    .from(schema.organizations)
    .where(eq(schema.organizations.id, input.organizationId))
    .limit(1);

  if (!connection || !organization) {
    throw new Error("canva_session_not_found");
  }

  const projects = await listCanvaAccessibleProjects({
    organizationId: input.organizationId,
    apiKeyId: connection.apiKeyId,
    userId: input.userId,
  });

  // The project can be one that this person may not open: the connection is shared.
  const project = projects.find((entry) => entry.id === connection.projectId) ?? null;

  return {
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug ?? null,
    },
    project,
    projects,
    connection: {
      id: connection.id,
      displayName: connection.displayName,
      sourceLocale: connection.sourceLocale,
      targetLocales: connection.targetLocales,
    },
  };
}

export async function bindCanvaConnectionProject(input: {
  organizationId: string;
  connectionId: string;
  userId: string | null;
  projectId: string;
}): Promise<CanvaConnectionSession> {
  const connection = await getCanvaConnection({
    organizationId: input.organizationId,
    connectionId: input.connectionId,
  });
  if (!connection) {
    throw new Error("canva_session_not_found");
  }

  const locales = await loadProjectLocaleSnapshot({
    organizationId: input.organizationId,
    projectId: input.projectId,
  });
  const accessible = await listCanvaAccessibleProjects({
    organizationId: input.organizationId,
    apiKeyId: connection.apiKeyId,
    userId: input.userId,
  });
  if (!accessible.some((project) => project.id === input.projectId)) {
    throw new Error("canva_project_not_found");
  }

  const [updated] = await db
    .update(schema.canvaConnections)
    .set({
      projectId: input.projectId,
      sourceLocale: locales.sourceLocale,
      targetLocales: locales.targetLocales,
    })
    .where(
      and(
        eq(schema.canvaConnections.organizationId, input.organizationId),
        eq(schema.canvaConnections.id, input.connectionId),
      ),
    )
    .returning({ id: schema.canvaConnections.id });

  if (!updated) {
    throw new Error("canva_session_not_found");
  }

  return getCanvaConnectionSession({
    organizationId: input.organizationId,
    connectionId: input.connectionId,
    userId: input.userId,
  });
}

export async function listCanvaConnections(input: {
  organizationId: string;
}): Promise<CanvaConnectionSummary[]> {
  const rows = await db
    .select()
    .from(schema.canvaConnections)
    .where(eq(schema.canvaConnections.organizationId, input.organizationId))
    .orderBy(desc(schema.canvaConnections.createdAt));

  return rows.map(serializeConnection);
}

export async function getCanvaConnection(input: {
  organizationId: string;
  connectionId: string;
  database?: DatabaseClient;
}): Promise<CanvaConnectionSummary | null> {
  const database = input.database ?? db;
  const [connection] = await database
    .select()
    .from(schema.canvaConnections)
    .where(
      and(
        eq(schema.canvaConnections.organizationId, input.organizationId),
        eq(schema.canvaConnections.id, input.connectionId),
      ),
    )
    .limit(1);

  return connection ? serializeConnection(connection) : null;
}

async function createCanvaOAuthApiKey(
  input: { organizationId: string; userId: string },
  database: DatabaseClient = db,
) {
  const plainKey = generateApiKey();
  const [apiKey] = await database
    .insert(schema.organizationApiKeys)
    .values({
      organizationId: input.organizationId,
      name: CANVA_OAUTH_CONNECTION_NAME,
      keyHash: hashApiKey(plainKey),
      keyPrefix: getApiKeyPrefix(plainKey),
      permissions: [...REQUIRED_API_KEY_PERMISSIONS],
      createdByUserId: input.userId,
    })
    .returning({ id: schema.organizationApiKeys.id });

  if (!apiKey) {
    throw new Error("canva_api_key_create_failed");
  }

  return apiKey;
}

/**
 * Removing a member revokes their API keys, the one behind the workspace's Canva connection too.
 * The plugin must go on for everyone else, so the connection gets a key of the person who asks.
 * A key that someone revoked while its owner is still a member stays revoked.
 *
 * Returns the connection's usable key, or null when it has none.
 */
export async function renewCanvaConnectionKeyOfFormerMember(input: {
  organizationId: string;
  connectionId: string;
  userId: string;
}): Promise<string | null> {
  return db.transaction(async (tx) => {
    // The lock keeps requests at the same time from each making a key.
    const [connection] = await tx
      .select({ apiKeyId: schema.canvaConnections.apiKeyId })
      .from(schema.canvaConnections)
      .where(
        and(
          eq(schema.canvaConnections.id, input.connectionId),
          eq(schema.canvaConnections.organizationId, input.organizationId),
        ),
      )
      .limit(1)
      .for("update");
    if (!connection) {
      return null;
    }
    const state = await readConnectionKeyState(tx, {
      organizationId: input.organizationId,
      apiKeyId: connection.apiKeyId,
    });
    if (state !== "owner_left") {
      return state === "active" ? connection.apiKeyId : null;
    }
    const apiKey = await createCanvaOAuthApiKey(input, tx);
    // The former member may still hold the connection token, so it must not work again.
    const connectionToken = generateCanvaConnectionToken();
    await tx
      .update(schema.canvaConnections)
      .set({
        apiKeyId: apiKey.id,
        connectionTokenHash: hashCanvaConnectionToken(connectionToken),
        connectionTokenPrefix: getCanvaConnectionTokenPrefix(connectionToken),
        updatedByUserId: input.userId,
      })
      .where(eq(schema.canvaConnections.id, input.connectionId));
    return apiKey.id;
  });
}

async function replaceUnusableCanvaConnection(input: {
  connection: CanvaConnectionSummary;
  userId: string;
}): Promise<CanvaConnectionSummary> {
  const { organizationId, id: connectionId } = input.connection;
  await renewCanvaConnectionKeyOfFormerMember({
    organizationId,
    connectionId,
    userId: input.userId,
  });
  const connection =
    (await getCanvaConnection({ organizationId, connectionId })) ?? input.connection;
  try {
    await assertApiKeyUsableForCanva({
      organizationId,
      apiKeyId: connection.apiKeyId,
    });
    return connection;
  } catch {
    const apiKey = await createCanvaOAuthApiKey({
      organizationId,
      userId: input.userId,
    });
    const replaced = await updateCanvaConnection({
      organizationId,
      userId: input.userId,
      connectionId,
      apiKeyId: apiKey.id,
    });
    if (!replaced) {
      throw new Error("canva_connection_replace_failed");
    }
    return replaced;
  }
}

export async function ensureCanvaConnection(input: {
  organizationId: string;
  userId: string;
  connectionId?: string;
}): Promise<CanvaConnectionSummary> {
  const existing = await listCanvaConnections({ organizationId: input.organizationId });
  const enabled = input.connectionId
    ? existing.find((connection) => connection.id === input.connectionId && connection.enabled)
    : existing.find((connection) => connection.enabled);
  if (enabled) {
    return replaceUnusableCanvaConnection({
      connection: enabled,
      userId: input.userId,
    });
  }

  const apiKey = await createCanvaOAuthApiKey({
    organizationId: input.organizationId,
    userId: input.userId,
  });
  const created = await createCanvaConnection({
    organizationId: input.organizationId,
    userId: input.userId,
    displayName: CANVA_OAUTH_CONNECTION_NAME,
    apiKeyId: apiKey.id,
  });
  return created.connection;
}

export function canvaOauthNeedsDefaultProject(
  accessibleProjects: CanvaSessionProject[],
  organizationHasNativeProjects: boolean,
): boolean {
  if (organizationHasNativeProjects) {
    return false;
  }

  return accessibleProjects.length === 0;
}

export async function organizationHasNativeProjects(organizationId: string): Promise<boolean> {
  const [project] = await db
    .select({ id: schema.projects.id })
    .from(schema.projects)
    .where(
      and(eq(schema.projects.organizationId, organizationId), eq(schema.projects.source, "native")),
    )
    .limit(1);

  return Boolean(project);
}

export async function ensureCanvaOauthDefaultProject(input: {
  organizationId: string;
  userId: string;
  connection: CanvaConnectionSummary;
  grantUserTeamAccess?: boolean;
}): Promise<Result<CanvaConnectionSummary, EnsureCanvaOauthDefaultProjectError>> {
  const accessibleProjects = await listCanvaAccessibleProjects({
    organizationId: input.organizationId,
    apiKeyId: input.connection.apiKeyId,
    userId: input.userId,
  });

  const hasNativeProjects = await organizationHasNativeProjects(input.organizationId);
  if (!canvaOauthNeedsDefaultProject(accessibleProjects, hasNativeProjects)) {
    return ok(input.connection);
  }

  const team = await ensureDefaultWorkspaceTeam(input.organizationId);

  const limitResult = await withWorkspaceResourceLimit(
    {
      organizationId: input.organizationId,
      featureId: workspaceResourceFeatureIds.projects,
      analyticsSource: "canva-oauth",
    },
    async (tx) =>
      insertWithAllocatedProjectIdentifier({
        organizationId: input.organizationId,
        name: CANVA_OAUTH_DEFAULT_PROJECT_NAME,
        database: tx,
        insert: async (identifier, attemptDb) => {
          const projectId = `project_${randomUUID()}`;
          const [project] = await attemptDb
            .insert(schema.projects)
            .values({
              id: projectId,
              organizationId: input.organizationId,
              teamId: team.id,
              createdByUserId: input.userId,
              updatedByUserId: input.userId,
              name: CANVA_OAUTH_DEFAULT_PROJECT_NAME,
              identifier,
              description: "",
              translationContext: "",
              source: "native",
              sourceLocale: CANVA_OAUTH_DEFAULT_SOURCE_LOCALE,
              targetLocales: [...CANVA_OAUTH_DEFAULT_TARGET_LOCALES],
            })
            .returning();

          if (!project) {
            throw new Error("canva_default_project_create_failed");
          }

          await ensureDefaultNativeProjectMemory({
            organizationId: input.organizationId,
            projectId: project.id,
            projectName: project.name,
            createdByUserId: input.userId,
            database: attemptDb,
          });

          return project;
        },
      }),
  );

  if (!limitResult.ok) {
    return err({ code: "canva_project_limit", error: limitResult.error });
  }

  const project = limitResult.value;

  await projectBranchService.ensureDefaultBranch({
    organizationId: input.organizationId,
    projectId: project.id,
    createdByUserId: input.userId,
  });

  if (input.grantUserTeamAccess) {
    await ensureTeamMembership({
      teamId: team.id,
      userId: input.userId,
      role: "member",
    });
  }

  return ok(input.connection);
}

export async function createCanvaConnection(input: {
  organizationId: string;
  userId: string;
  displayName: string;
  apiKeyId: string;
  projectId?: string;
  enabled?: boolean;
}): Promise<CanvaConnectionSecretResult> {
  await assertApiKeyUsableForCanva({
    organizationId: input.organizationId,
    apiKeyId: input.apiKeyId,
  });
  const locales = input.projectId
    ? await loadProjectLocaleSnapshot({
        organizationId: input.organizationId,
        projectId: input.projectId,
      })
    : { sourceLocale: "", targetLocales: [] as string[] };

  const connectionToken = generateCanvaConnectionToken();
  const [connection] = await db
    .insert(schema.canvaConnections)
    .values({
      organizationId: input.organizationId,
      apiKeyId: input.apiKeyId,
      projectId: input.projectId ?? null,
      createdByUserId: input.userId,
      updatedByUserId: input.userId,
      displayName: input.displayName,
      sourceLocale: locales.sourceLocale,
      targetLocales: locales.targetLocales,
      enabled: input.enabled ?? true,
      connectionTokenHash: hashCanvaConnectionToken(connectionToken),
      connectionTokenPrefix: getCanvaConnectionTokenPrefix(connectionToken),
    })
    .returning();

  if (!connection) {
    throw new Error("canva_connection_create_failed");
  }

  return {
    connection: serializeConnection(connection),
    connectionToken,
  };
}

export async function updateCanvaConnection(input: {
  organizationId: string;
  userId: string;
  connectionId: string;
  displayName?: string;
  apiKeyId?: string;
  projectId?: string;
  enabled?: boolean;
}): Promise<CanvaConnectionSummary | null> {
  const existing = await getCanvaConnection({
    organizationId: input.organizationId,
    connectionId: input.connectionId,
  });
  if (!existing) {
    return null;
  }

  if (input.apiKeyId) {
    await assertApiKeyUsableForCanva({
      organizationId: input.organizationId,
      apiKeyId: input.apiKeyId,
    });
  }

  const nextProjectId = input.projectId !== undefined ? input.projectId : existing.projectId;
  const locales = nextProjectId
    ? await loadProjectLocaleSnapshot({
        organizationId: input.organizationId,
        projectId: nextProjectId,
      })
    : { sourceLocale: "", targetLocales: [] as string[] };

  const [connection] = await db
    .update(schema.canvaConnections)
    .set({
      displayName: input.displayName,
      apiKeyId: input.apiKeyId,
      projectId: input.projectId,
      sourceLocale: locales.sourceLocale,
      targetLocales: locales.targetLocales,
      enabled: input.enabled,
      updatedByUserId: input.userId,
    })
    .where(
      and(
        eq(schema.canvaConnections.organizationId, input.organizationId),
        eq(schema.canvaConnections.id, input.connectionId),
      ),
    )
    .returning();

  return connection ? serializeConnection(connection) : null;
}

export async function deleteCanvaConnection(input: {
  organizationId: string;
  connectionId: string;
}): Promise<boolean> {
  const [deleted] = await db
    .delete(schema.canvaConnections)
    .where(
      and(
        eq(schema.canvaConnections.organizationId, input.organizationId),
        eq(schema.canvaConnections.id, input.connectionId),
      ),
    )
    .returning({ id: schema.canvaConnections.id });

  return Boolean(deleted);
}

export async function regenerateCanvaConnectionToken(input: {
  organizationId: string;
  userId: string;
  connectionId: string;
  database?: DatabaseClient;
}): Promise<CanvaConnectionSecretResult | null> {
  const database = input.database ?? db;
  const existing = await getCanvaConnection({
    organizationId: input.organizationId,
    connectionId: input.connectionId,
    database,
  });
  if (!existing) {
    return null;
  }

  const connectionToken = generateCanvaConnectionToken();
  const [connection] = await database
    .update(schema.canvaConnections)
    .set({
      connectionTokenHash: hashCanvaConnectionToken(connectionToken),
      connectionTokenPrefix: getCanvaConnectionTokenPrefix(connectionToken),
      canvaBrandId: null,
      updatedByUserId: input.userId,
    })
    .where(
      and(
        eq(schema.canvaConnections.organizationId, input.organizationId),
        eq(schema.canvaConnections.id, input.connectionId),
      ),
    )
    .returning();

  if (!connection) {
    return null;
  }

  return {
    connection: serializeConnection(connection),
    connectionToken,
  };
}

export async function getCanvaConnectionByToken(connectionToken: string) {
  const tokenHash = hashCanvaConnectionToken(connectionToken);
  const [connection] = await db
    .select()
    .from(schema.canvaConnections)
    .where(eq(schema.canvaConnections.connectionTokenHash, tokenHash))
    .limit(1);

  return connection ?? null;
}

function isUniqueViolation(error: unknown) {
  if (!(error instanceof Error)) {
    return false;
  }

  if ("code" in error && error.code === "23505") {
    return true;
  }

  const cause = "cause" in error ? error.cause : undefined;
  return typeof cause === "object" && cause !== null && "code" in cause && cause.code === "23505";
}

export async function bindCanvaConnectionBrand(input: {
  connectionId: string;
  organizationId: string;
  canvaBrandId: string;
}) {
  try {
    await db.transaction(async (tx) => {
      const [existingBrandConnection] = await tx
        .select({ id: schema.canvaConnections.id })
        .from(schema.canvaConnections)
        .where(
          and(
            eq(schema.canvaConnections.organizationId, input.organizationId),
            eq(schema.canvaConnections.canvaBrandId, input.canvaBrandId),
          ),
        )
        .limit(1);

      if (existingBrandConnection && existingBrandConnection.id !== input.connectionId) {
        throw new Error("canva_brand_already_bound");
      }

      await tx
        .update(schema.canvaConnections)
        .set({
          canvaBrandId: input.canvaBrandId,
          lastUsedAt: new Date(),
        })
        .where(
          and(
            eq(schema.canvaConnections.id, input.connectionId),
            eq(schema.canvaConnections.organizationId, input.organizationId),
            isNull(schema.canvaConnections.canvaBrandId),
          ),
        );
    });
  } catch (error) {
    if (error instanceof Error && error.message === "canva_brand_already_bound") {
      throw error;
    }
    if (isUniqueViolation(error)) {
      throw new Error("canva_brand_already_bound");
    }
    throw error;
  }
}

export async function touchCanvaConnectionUsage(connectionId: string) {
  await db
    .update(schema.canvaConnections)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.canvaConnections.id, connectionId));
}
