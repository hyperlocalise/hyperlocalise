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
import { and, desc, eq } from "drizzle-orm";

import { resolveApiKeyTeamAccessContext } from "@/api/auth/api-key-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { buildAccessibleProjectsWhere } from "@/api/auth/team-access";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { readConnectionKeyState } from "@/lib/security/connection-key-state";
import { generateApiKey, getApiKeyPrefix, hashApiKey } from "@/lib/security/api-keys";

import {
  generateFigmaConnectionToken,
  getFigmaConnectionTokenPrefix,
  hashFigmaConnectionToken,
} from "./connection-token";
import type {
  FigmaConnectionSecretResult,
  FigmaConnectionSession,
  FigmaConnectionSummary,
  FigmaSessionProject,
} from "./types";

type FigmaConnectionRow = typeof schema.figmaConnections.$inferSelect;

const REQUIRED_API_KEY_PERMISSIONS = ["files:read", "files:write", "jobs:read", "jobs:write"];
const FIGMA_OAUTH_CONNECTION_NAME = "Figma";

function serializeConnection(connection: FigmaConnectionRow): FigmaConnectionSummary {
  return {
    id: connection.id,
    organizationId: connection.organizationId,
    apiKeyId: connection.apiKeyId,
    displayName: connection.displayName,
    connectionTokenPrefix: connection.connectionTokenPrefix,
    enabled: connection.enabled,
    lastUsedAt: connection.lastUsedAt?.toISOString() ?? null,
    createdAt: connection.createdAt.toISOString(),
    updatedAt: connection.updatedAt.toISOString(),
  };
}

export async function assertApiKeyUsableForFigma(input: {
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
    throw new Error("figma_api_key_not_found");
  }

  const missingPermission = REQUIRED_API_KEY_PERMISSIONS.find(
    (permission) => !apiKey.permissions.includes(permission),
  );
  if (missingPermission) {
    throw new Error("figma_api_key_missing_permissions");
  }

  return apiKey;
}

function serializeSessionProject(project: {
  id: string;
  name: string;
  sourceLocale: string | null;
  targetLocales: string[] | null;
}): FigmaSessionProject {
  return {
    id: project.id,
    name: project.name,
    sourceLocale: project.sourceLocale ?? "",
    targetLocales: project.targetLocales ?? [],
  };
}

async function listFigmaAccessibleProjects(input: {
  organizationId: string;
  apiKeyId: string;
  userId: string | null;
}): Promise<FigmaSessionProject[]> {
  const teamAccess = await resolveTeamAccessForFigmaConnection(input);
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

export async function getFigmaConnectionSession(input: {
  organizationId: string;
  connectionId: string;
  /** Who signed in from the plugin. Null for a connection token. */
  userId: string | null;
}): Promise<FigmaConnectionSession> {
  const connection = await getFigmaConnection({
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
    throw new Error("figma_session_not_found");
  }

  const projects = await listFigmaAccessibleProjects({
    organizationId: input.organizationId,
    apiKeyId: connection.apiKeyId,
    userId: input.userId,
  });

  return {
    organization: {
      id: organization.id,
      name: organization.name,
      slug: organization.slug ?? null,
    },
    projects,
    connection: {
      id: connection.id,
      displayName: connection.displayName,
    },
  };
}

export async function listFigmaConnections(input: {
  organizationId: string;
}): Promise<FigmaConnectionSummary[]> {
  const rows = await db
    .select()
    .from(schema.figmaConnections)
    .where(eq(schema.figmaConnections.organizationId, input.organizationId))
    .orderBy(desc(schema.figmaConnections.createdAt));

  return rows.map(serializeConnection);
}

export async function getFigmaConnection(input: {
  organizationId: string;
  connectionId: string;
  database?: DatabaseClient;
}): Promise<FigmaConnectionSummary | null> {
  const database = input.database ?? db;
  const [connection] = await database
    .select()
    .from(schema.figmaConnections)
    .where(
      and(
        eq(schema.figmaConnections.organizationId, input.organizationId),
        eq(schema.figmaConnections.id, input.connectionId),
      ),
    )
    .limit(1);

  return connection ? serializeConnection(connection) : null;
}

export async function createFigmaConnection(input: {
  organizationId: string;
  userId: string;
  displayName: string;
  apiKeyId: string;
  enabled?: boolean;
}): Promise<FigmaConnectionSecretResult> {
  await assertApiKeyUsableForFigma({
    organizationId: input.organizationId,
    apiKeyId: input.apiKeyId,
  });

  const connectionToken = generateFigmaConnectionToken();
  const [connection] = await db
    .insert(schema.figmaConnections)
    .values({
      organizationId: input.organizationId,
      apiKeyId: input.apiKeyId,
      createdByUserId: input.userId,
      updatedByUserId: input.userId,
      displayName: input.displayName,
      enabled: input.enabled ?? true,
      connectionTokenHash: hashFigmaConnectionToken(connectionToken),
      connectionTokenPrefix: getFigmaConnectionTokenPrefix(connectionToken),
    })
    .returning();

  if (!connection) {
    throw new Error("figma_connection_create_failed");
  }

  return {
    connection: serializeConnection(connection),
    connectionToken,
  };
}

export async function updateFigmaConnection(input: {
  organizationId: string;
  userId: string;
  connectionId: string;
  displayName?: string;
  apiKeyId?: string;
  enabled?: boolean;
}): Promise<FigmaConnectionSummary | null> {
  const existing = await getFigmaConnection({
    organizationId: input.organizationId,
    connectionId: input.connectionId,
  });
  if (!existing) {
    return null;
  }

  if (input.apiKeyId) {
    await assertApiKeyUsableForFigma({
      organizationId: input.organizationId,
      apiKeyId: input.apiKeyId,
    });
  }

  const [connection] = await db
    .update(schema.figmaConnections)
    .set({
      displayName: input.displayName,
      apiKeyId: input.apiKeyId,
      enabled: input.enabled,
      updatedByUserId: input.userId,
    })
    .where(
      and(
        eq(schema.figmaConnections.organizationId, input.organizationId),
        eq(schema.figmaConnections.id, input.connectionId),
      ),
    )
    .returning();

  return connection ? serializeConnection(connection) : null;
}

export async function getFigmaConnectionByToken(connectionToken: string) {
  const tokenHash = hashFigmaConnectionToken(connectionToken);
  const [connection] = await db
    .select()
    .from(schema.figmaConnections)
    .where(eq(schema.figmaConnections.connectionTokenHash, tokenHash))
    .limit(1);

  return connection ?? null;
}

export async function touchFigmaConnectionUsage(connectionId: string) {
  await db
    .update(schema.figmaConnections)
    .set({ lastUsedAt: new Date() })
    .where(eq(schema.figmaConnections.id, connectionId));
}

/**
 * The access a plugin request has. A sign-in acts for the person who signed in, with the role they
 * have now, as in go-svc (`figma-plugin-auth.go`). A connection token belongs to no one person, so
 * it acts for the person who created the connection's API key.
 */
export async function resolveTeamAccessForFigmaConnection(input: {
  organizationId: string;
  apiKeyId: string;
  userId: string | null;
}): Promise<ApiAuthContext | null> {
  try {
    await assertApiKeyUsableForFigma({
      organizationId: input.organizationId,
      apiKeyId: input.apiKeyId,
    });
  } catch {
    return null;
  }

  if (input.userId) {
    return resolveApiKeyTeamAccessContext({
      organizationId: input.organizationId,
      createdByUserId: input.userId,
    });
  }

  const [apiKey] = await db
    .select({
      createdByUserId: schema.organizationApiKeys.createdByUserId,
    })
    .from(schema.organizationApiKeys)
    .where(
      and(
        eq(schema.organizationApiKeys.id, input.apiKeyId),
        eq(schema.organizationApiKeys.organizationId, input.organizationId),
      ),
    )
    .limit(1);

  if (!apiKey?.createdByUserId) {
    return null;
  }

  return resolveApiKeyTeamAccessContext({
    organizationId: input.organizationId,
    createdByUserId: apiKey.createdByUserId,
  });
}

/**
 * A key for the connection to act as. The plugin authenticates with OAuth tokens, so the
 * secret is never shown or stored: only the key's permissions and creator matter.
 */
async function createFigmaOauthApiKey(
  input: { organizationId: string; userId: string },
  database: DatabaseClient = db,
) {
  const plainKey = generateApiKey();
  const [apiKey] = await database
    .insert(schema.organizationApiKeys)
    .values({
      organizationId: input.organizationId,
      name: FIGMA_OAUTH_CONNECTION_NAME,
      keyHash: hashApiKey(plainKey),
      keyPrefix: getApiKeyPrefix(plainKey),
      permissions: [...REQUIRED_API_KEY_PERMISSIONS],
      createdByUserId: input.userId,
    })
    .returning({ id: schema.organizationApiKeys.id });

  if (!apiKey) {
    throw new Error("figma_api_key_create_failed");
  }

  return apiKey;
}

/**
 * Removing a member revokes their API keys, the one behind the workspace's Figma connection too.
 * The plugin must go on for everyone else, so the connection gets a key of the person who asks.
 * A key that someone revoked while its owner is still a member stays revoked.
 *
 * Returns the connection's usable key, or null when it has none.
 */
export async function renewFigmaConnectionKeyOfFormerMember(input: {
  organizationId: string;
  connectionId: string;
  userId: string;
}): Promise<string | null> {
  return db.transaction(async (tx) => {
    // The lock keeps requests at the same time from each making a key.
    const [connection] = await tx
      .select({ apiKeyId: schema.figmaConnections.apiKeyId })
      .from(schema.figmaConnections)
      .where(
        and(
          eq(schema.figmaConnections.id, input.connectionId),
          eq(schema.figmaConnections.organizationId, input.organizationId),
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
    const apiKey = await createFigmaOauthApiKey(input, tx);
    // The former member may still hold the connection token, so it must not work again.
    const connectionToken = generateFigmaConnectionToken();
    await tx
      .update(schema.figmaConnections)
      .set({
        apiKeyId: apiKey.id,
        connectionTokenHash: hashFigmaConnectionToken(connectionToken),
        connectionTokenPrefix: getFigmaConnectionTokenPrefix(connectionToken),
        updatedByUserId: input.userId,
      })
      .where(eq(schema.figmaConnections.id, input.connectionId));
    return apiKey.id;
  });
}

/** Gives a connection a fresh key when its key was revoked or lost a permission. */
async function replaceUnusableFigmaConnection(input: {
  connection: FigmaConnectionSummary;
  userId: string;
}): Promise<FigmaConnectionSummary> {
  const { organizationId, id: connectionId } = input.connection;
  await renewFigmaConnectionKeyOfFormerMember({
    organizationId,
    connectionId,
    userId: input.userId,
  });
  const connection =
    (await getFigmaConnection({ organizationId, connectionId })) ?? input.connection;
  try {
    await assertApiKeyUsableForFigma({
      organizationId,
      apiKeyId: connection.apiKeyId,
    });
    return connection;
  } catch {
    const apiKey = await createFigmaOauthApiKey({
      organizationId,
      userId: input.userId,
    });
    const replaced = await updateFigmaConnection({
      organizationId,
      userId: input.userId,
      connectionId,
      apiKeyId: apiKey.id,
    });
    if (!replaced) {
      throw new Error("figma_connection_replace_failed");
    }
    return replaced;
  }
}

/**
 * Returns a usable Figma connection for the workspace, creating one (with its own key) when
 * none is turned on. Used when someone approves the plugin, so nobody has to set up a key first.
 */
export async function ensureFigmaConnection(input: {
  organizationId: string;
  userId: string;
  connectionId?: string;
}): Promise<FigmaConnectionSummary> {
  const existing = await listFigmaConnections({ organizationId: input.organizationId });
  const enabled = input.connectionId
    ? existing.find((connection) => connection.id === input.connectionId && connection.enabled)
    : existing.find((connection) => connection.enabled);
  if (enabled) {
    return replaceUnusableFigmaConnection({ connection: enabled, userId: input.userId });
  }

  const apiKey = await createFigmaOauthApiKey({
    organizationId: input.organizationId,
    userId: input.userId,
  });
  const created = await createFigmaConnection({
    organizationId: input.organizationId,
    userId: input.userId,
    displayName: FIGMA_OAUTH_CONNECTION_NAME,
    apiKeyId: apiKey.id,
  });
  return created.connection;
}
