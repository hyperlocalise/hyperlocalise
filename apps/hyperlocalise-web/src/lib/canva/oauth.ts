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
import {
  createHash,
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
  webcrypto,
} from "node:crypto";

import { and, eq, exists, gt, isNull } from "drizzle-orm";

import { hasCapability } from "@/api/auth/policy";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import { membershipIsNotVendor } from "@/lib/workos/vendor-membership";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { env } from "@/lib/env";

import { renewCanvaConnectionKeyOfFormerMember } from "./connections";

const ACCESS_TOKEN_PREFIX = "hl_canva_at_";
const REFRESH_TOKEN_PREFIX = "hl_canva_rt_";
const DEFAULT_CANVA_REDIRECT_URI = "https://www.canva.com/apps/oauth/authorized";
const ACCESS_TOKEN_LIFETIME_SECONDS = 60 * 60;
const REFRESH_TOKEN_LIFETIME_MS = 90 * 24 * 60 * 60 * 1000;
const AUTHORIZATION_CODE_LIFETIME_MS = 10 * 60 * 1000;
const TOKEN_LOOKUP_DIGEST_BYTES = 32;
const TOKEN_LOOKUP_SCRYPT_OPTIONS = {
  N: 16,
  r: 8,
  p: 1,
  maxmem: 32 * 1024 * 1024,
} as const;

export const CANVA_OAUTH_REQUEST_COOKIE = "hl_canva_oauth_req";
export const CANVA_OAUTH_SCOPE = "canva";

export type CanvaOauthAuthorizationRequest = {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: "S256";
  scope: string;
  state?: string;
  expiresAt: number;
  nonce: string;
};

export type CanvaOauthConnectionRecord = {
  id: string;
  userId: string;
  organizationId: string;
  apiKeyId: string;
  projectId: string | null;
  sourceLocale: string;
  targetLocales: string[];
  canvaBrandId: string | null;
  enabled: boolean;
};

export type CanvaOauthConsentConnection = {
  connectionId: string;
  displayName: string;
  enabled: boolean;
  organizationId: string;
  organizationName: string;
  organizationSlug: string | null;
  projectId: string | null;
  projectName: string | null;
  role: OrganizationMembershipRole;
};

export type CanvaOauthConsentWorkspace = {
  organizationId: string;
  organizationName: string;
  organizationSlug: string | null;
  role: OrganizationMembershipRole;
};

function getOauthSecret(): Buffer {
  const decoded = Buffer.from(env.PROVIDER_CREDENTIALS_MASTER_KEY, "base64");
  if (decoded.length === 32) {
    return decoded;
  }

  return createHash("sha256").update(env.PROVIDER_CREDENTIALS_MASTER_KEY).digest();
}

function base64Url(input: Buffer | string): string {
  return Buffer.from(input).toString("base64url");
}

function sign(value: string): string {
  return createHmac("sha256", getOauthSecret()).update(value).digest("base64url");
}

function constantTimeEqual(left: string, right: string): boolean {
  const leftBuffer = Buffer.from(left);
  const rightBuffer = Buffer.from(right);
  if (leftBuffer.length !== rightBuffer.length) {
    return false;
  }

  return timingSafeEqual(leftBuffer, rightBuffer);
}

function randomCredentialBytes(size: number): string {
  return Buffer.from(webcrypto.getRandomValues(new Uint8Array(size))).toString("base64url");
}

/** Keyed lookup digest for 256-bit random OAuth codes and tokens, not user passwords. */
export function digestCanvaOauthToken(value: string): string {
  return scryptSync(
    value,
    getOauthSecret(),
    TOKEN_LOOKUP_DIGEST_BYTES,
    TOKEN_LOOKUP_SCRYPT_OPTIONS,
  ).toString("hex");
}

export function generateCanvaOauthAccessToken(): string {
  return `${ACCESS_TOKEN_PREFIX}${randomCredentialBytes(32)}`;
}

export function generateCanvaOauthRefreshToken(): string {
  return `${REFRESH_TOKEN_PREFIX}${randomCredentialBytes(32)}`;
}

export function generateCanvaOauthAuthorizationCode(): string {
  return randomCredentialBytes(32);
}

export function verifyPkceChallenge(input: {
  codeVerifier: string;
  codeChallenge: string;
}): boolean {
  const expectedChallenge = createHash("sha256").update(input.codeVerifier).digest("base64url");
  return constantTimeEqual(expectedChallenge, input.codeChallenge);
}

export function isCanvaOauthConfigured(): boolean {
  return Boolean(env.CANVA_OAUTH_CLIENT_ID && env.CANVA_OAUTH_CLIENT_SECRET);
}

export function getCanvaOauthRedirectAllowlist(): string[] {
  const configured =
    env.CANVA_OAUTH_REDIRECT_URI?.split(",")
      .map((value) => value.trim())
      .filter(Boolean) ?? [];

  const redirects = new Set(configured.length > 0 ? configured : [DEFAULT_CANVA_REDIRECT_URI]);

  if (env.NODE_ENV === "development") {
    redirects.add("http://localhost:3000/oauth/callback");
    redirects.add("https://www.canva.com/apps/oauth/authorized");
  }

  return [...redirects];
}

export function isAllowedCanvaOauthRedirectUri(redirectUri: string): boolean {
  return getCanvaOauthRedirectAllowlist().includes(redirectUri);
}

export function createCanvaOauthAuthorizationRequest(
  payload: Omit<CanvaOauthAuthorizationRequest, "expiresAt" | "nonce">,
): string {
  const fullPayload: CanvaOauthAuthorizationRequest = {
    ...payload,
    expiresAt: Date.now() + 15 * 60 * 1000,
    nonce: randomBytes(16).toString("base64url"),
  };
  const encodedPayload = base64Url(JSON.stringify(fullPayload));
  return `${encodedPayload}.${sign(encodedPayload)}`;
}

export function parseCanvaOauthAuthorizationRequest(
  token: string,
): CanvaOauthAuthorizationRequest | null {
  const [encodedPayload, signature] = token.split(".");
  if (!encodedPayload || !signature || !constantTimeEqual(signature, sign(encodedPayload))) {
    return null;
  }

  let payload: CanvaOauthAuthorizationRequest;
  try {
    payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
  } catch {
    return null;
  }

  if (payload.expiresAt < Date.now()) {
    return null;
  }

  return payload;
}

export function authenticateCanvaOauthClient(input: {
  authorizationHeader?: string;
  clientId?: string;
  clientSecret?: string;
}): boolean {
  const expectedClientId = env.CANVA_OAUTH_CLIENT_ID;
  const expectedClientSecret = env.CANVA_OAUTH_CLIENT_SECRET;
  if (!expectedClientId || !expectedClientSecret) {
    return false;
  }

  let headerClientId: string | undefined;
  let headerClientSecret: string | undefined;
  if (input.authorizationHeader?.startsWith("Basic ")) {
    try {
      const decoded = Buffer.from(input.authorizationHeader.slice("Basic ".length), "base64")
        .toString("utf8")
        .split(":");
      headerClientId = decoded[0];
      headerClientSecret = decoded.slice(1).join(":");
    } catch {
      return false;
    }
  }

  const clientId = headerClientId ?? input.clientId;
  const clientSecret = headerClientSecret ?? input.clientSecret;
  if (!clientId || !clientSecret) {
    return false;
  }

  return (
    constantTimeEqual(clientId, expectedClientId) &&
    constantTimeEqual(clientSecret, expectedClientSecret)
  );
}

export async function createCanvaOauthAuthorizationCode(input: {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  userId: string;
  organizationId: string;
  connectionId: string;
}): Promise<string> {
  const code = generateCanvaOauthAuthorizationCode();
  await db.insert(schema.canvaOauthAuthorizationCodes).values({
    codeHash: digestCanvaOauthToken(code),
    clientId: input.clientId,
    redirectUri: input.redirectUri,
    codeChallenge: input.codeChallenge,
    codeChallengeMethod: "S256",
    userId: input.userId,
    organizationId: input.organizationId,
    connectionId: input.connectionId,
    expiresAt: new Date(Date.now() + AUTHORIZATION_CODE_LIFETIME_MS),
  });
  return code;
}

async function lockLiveOrganizationMembership(
  database: DatabaseClient,
  userId: string,
  organizationId: string,
) {
  const [membership] = await database
    .select({ id: schema.organizationMemberships.id })
    .from(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.userId, userId),
        eq(schema.organizationMemberships.organizationId, organizationId),
        membershipIsNotVendor,
      ),
    )
    .limit(1)
    .for("update");
  return membership ?? null;
}

async function insertCanvaOauthTokens(
  database: DatabaseClient,
  input: { connectionId: string; userId: string; organizationId: string },
) {
  const accessToken = generateCanvaOauthAccessToken();
  const refreshToken = generateCanvaOauthRefreshToken();
  const now = Date.now();

  const [inserted] = await database
    .insert(schema.canvaOauthTokens)
    .values({
      connectionId: input.connectionId,
      userId: input.userId,
      organizationId: input.organizationId,
      accessTokenHash: digestCanvaOauthToken(accessToken),
      refreshTokenHash: digestCanvaOauthToken(refreshToken),
      accessTokenExpiresAt: new Date(now + ACCESS_TOKEN_LIFETIME_SECONDS * 1000),
      refreshTokenExpiresAt: new Date(now + REFRESH_TOKEN_LIFETIME_MS),
    })
    .returning({ id: schema.canvaOauthTokens.id });

  if (!inserted) {
    return null;
  }

  return {
    accessToken,
    refreshToken,
    expiresIn: ACCESS_TOKEN_LIFETIME_SECONDS,
    scope: CANVA_OAUTH_SCOPE,
  };
}

async function loadValidCanvaOauthAuthorizationCode(
  input: {
    code: string;
    clientId: string;
    redirectUri: string;
    codeVerifier: string;
  },
  database: DatabaseClient,
) {
  const [row] = await database
    .select()
    .from(schema.canvaOauthAuthorizationCodes)
    .where(eq(schema.canvaOauthAuthorizationCodes.codeHash, digestCanvaOauthToken(input.code)))
    .limit(1);

  if (
    !row ||
    row.consumedAt ||
    row.expiresAt.getTime() < Date.now() ||
    row.clientId !== input.clientId ||
    row.redirectUri !== input.redirectUri ||
    !verifyPkceChallenge({
      codeVerifier: input.codeVerifier,
      codeChallenge: row.codeChallenge,
    })
  ) {
    return null;
  }

  return row;
}

async function markCanvaOauthAuthorizationCodeConsumed(database: DatabaseClient, codeId: string) {
  const [consumed] = await database
    .update(schema.canvaOauthAuthorizationCodes)
    .set({ consumedAt: new Date() })
    .where(
      and(
        eq(schema.canvaOauthAuthorizationCodes.id, codeId),
        isNull(schema.canvaOauthAuthorizationCodes.consumedAt),
      ),
    )
    .returning({ id: schema.canvaOauthAuthorizationCodes.id });
  return consumed ?? null;
}

export async function issueCanvaOauthTokens(input: {
  connectionId: string;
  userId: string;
  organizationId: string;
}) {
  return db.transaction(async (tx) => {
    const membership = await lockLiveOrganizationMembership(tx, input.userId, input.organizationId);
    if (!membership) {
      return null;
    }
    return insertCanvaOauthTokens(tx, input);
  });
}

export async function exchangeCanvaOauthAuthorizationCode(input: {
  code: string;
  clientId: string;
  redirectUri: string;
  codeVerifier: string;
}) {
  return db.transaction(async (tx) => {
    const row = await loadValidCanvaOauthAuthorizationCode(input, tx);
    if (!row) {
      return null;
    }

    const membership = await lockLiveOrganizationMembership(tx, row.userId, row.organizationId);
    if (!membership) {
      return null;
    }

    const consumed = await markCanvaOauthAuthorizationCodeConsumed(tx, row.id);
    if (!consumed) {
      return null;
    }

    return insertCanvaOauthTokens(tx, {
      connectionId: row.connectionId,
      userId: row.userId,
      organizationId: row.organizationId,
    });
  });
}

export async function refreshCanvaOauthTokens(refreshToken: string) {
  const refreshTokenHash = digestCanvaOauthToken(refreshToken);
  const [row] = await db
    .select()
    .from(schema.canvaOauthTokens)
    .where(eq(schema.canvaOauthTokens.refreshTokenHash, refreshTokenHash))
    .limit(1);

  if (!row || row.revokedAt || isCanvaOauthRefreshExpired(row)) {
    return null;
  }

  const [membership] = await db
    .select({ id: schema.organizationMemberships.id })
    .from(schema.organizationMemberships)
    .where(
      and(
        eq(schema.organizationMemberships.userId, row.userId),
        eq(schema.organizationMemberships.organizationId, row.organizationId),
        membershipIsNotVendor,
      ),
    )
    .limit(1);
  if (!membership) {
    await revokeCanvaOauthTokenRow(row.id);
    return null;
  }

  const accessToken = generateCanvaOauthAccessToken();
  const nextRefreshToken = generateCanvaOauthRefreshToken();
  const now = Date.now();

  const [updated] = await db
    .update(schema.canvaOauthTokens)
    .set({
      accessTokenHash: digestCanvaOauthToken(accessToken),
      refreshTokenHash: digestCanvaOauthToken(nextRefreshToken),
      accessTokenExpiresAt: new Date(now + ACCESS_TOKEN_LIFETIME_SECONDS * 1000),
    })
    .where(
      and(
        eq(schema.canvaOauthTokens.id, row.id),
        eq(schema.canvaOauthTokens.refreshTokenHash, refreshTokenHash),
        isNull(schema.canvaOauthTokens.revokedAt),
        liveOrganizationMembershipExists(row.userId, row.organizationId),
      ),
    )
    .returning({ id: schema.canvaOauthTokens.id });

  if (!updated) {
    return null;
  }

  return {
    accessToken,
    refreshToken: nextRefreshToken,
    expiresIn: ACCESS_TOKEN_LIFETIME_SECONDS,
    scope: CANVA_OAUTH_SCOPE,
  };
}

export async function revokeCanvaOauthToken(token: string): Promise<boolean> {
  const tokenHash = digestCanvaOauthToken(token);
  const [byAccess] = await db
    .update(schema.canvaOauthTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.canvaOauthTokens.accessTokenHash, tokenHash),
        isNull(schema.canvaOauthTokens.revokedAt),
      ),
    )
    .returning({ id: schema.canvaOauthTokens.id });

  if (byAccess) {
    return true;
  }

  const [byRefresh] = await db
    .update(schema.canvaOauthTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(schema.canvaOauthTokens.refreshTokenHash, tokenHash),
        isNull(schema.canvaOauthTokens.revokedAt),
      ),
    )
    .returning({ id: schema.canvaOauthTokens.id });

  return Boolean(byRefresh);
}

export async function getCanvaConnectionByOauthAccessToken(
  accessToken: string,
): Promise<CanvaOauthConnectionRecord | null> {
  const [row] = await db
    .select({
      id: schema.canvaConnections.id,
      organizationId: schema.canvaConnections.organizationId,
      apiKeyId: schema.canvaConnections.apiKeyId,
      projectId: schema.canvaConnections.projectId,
      sourceLocale: schema.canvaConnections.sourceLocale,
      targetLocales: schema.canvaConnections.targetLocales,
      canvaBrandId: schema.canvaConnections.canvaBrandId,
      enabled: schema.canvaConnections.enabled,
      userId: schema.canvaOauthTokens.userId,
      keyRevokedAt: schema.organizationApiKeys.revokedAt,
      revokedAt: schema.canvaOauthTokens.revokedAt,
      accessTokenExpiresAt: schema.canvaOauthTokens.accessTokenExpiresAt,
    })
    .from(schema.canvaOauthTokens)
    .innerJoin(
      schema.canvaConnections,
      eq(schema.canvaOauthTokens.connectionId, schema.canvaConnections.id),
    )
    .innerJoin(
      schema.organizationApiKeys,
      eq(schema.organizationApiKeys.id, schema.canvaConnections.apiKeyId),
    )
    .innerJoin(
      schema.organizationMemberships,
      and(
        eq(schema.organizationMemberships.userId, schema.canvaOauthTokens.userId),
        eq(schema.organizationMemberships.organizationId, schema.canvaOauthTokens.organizationId),
        membershipIsNotVendor,
      ),
    )
    .where(
      and(
        eq(schema.canvaOauthTokens.accessTokenHash, digestCanvaOauthToken(accessToken)),
        isNull(schema.canvaOauthTokens.revokedAt),
        gt(schema.canvaOauthTokens.accessTokenExpiresAt, new Date()),
      ),
    )
    .limit(1);

  if (!row) {
    return null;
  }

  const renewedKeyId = row.keyRevokedAt
    ? await renewCanvaConnectionKeyOfFormerMember({
        organizationId: row.organizationId,
        connectionId: row.id,
        userId: row.userId,
      })
    : null;

  return {
    id: row.id,
    userId: row.userId,
    organizationId: row.organizationId,
    apiKeyId: renewedKeyId ?? row.apiKeyId,
    projectId: row.projectId,
    sourceLocale: row.sourceLocale,
    targetLocales: row.targetLocales ?? [],
    canvaBrandId: row.canvaBrandId,
    enabled: row.enabled,
  };
}

function liveOrganizationMembershipExists(userId: string, organizationId: string) {
  return exists(
    db
      .select({ id: schema.organizationMemberships.id })
      .from(schema.organizationMemberships)
      .where(
        and(
          eq(schema.organizationMemberships.userId, userId),
          eq(schema.organizationMemberships.organizationId, organizationId),
          membershipIsNotVendor,
        ),
      ),
  );
}

function isCanvaOauthRefreshExpired(row: {
  createdAt: Date;
  refreshTokenExpiresAt: Date;
}): boolean {
  const issuedCapMs = row.createdAt.getTime() + REFRESH_TOKEN_LIFETIME_MS;
  return Math.min(row.refreshTokenExpiresAt.getTime(), issuedCapMs) < Date.now();
}

async function revokeCanvaOauthTokenRow(tokenId: string): Promise<void> {
  await db
    .update(schema.canvaOauthTokens)
    .set({ revokedAt: new Date() })
    .where(and(eq(schema.canvaOauthTokens.id, tokenId), isNull(schema.canvaOauthTokens.revokedAt)));
}

export async function listCanvaOauthConsentWorkspaces(
  userId: string,
): Promise<CanvaOauthConsentWorkspace[]> {
  const rows = await db
    .select({
      organizationId: schema.organizations.id,
      organizationName: schema.organizations.name,
      organizationSlug: schema.organizations.slug,
      role: schema.organizationMemberships.role,
    })
    .from(schema.organizationMemberships)
    .innerJoin(
      schema.organizations,
      eq(schema.organizationMemberships.organizationId, schema.organizations.id),
    )
    .where(and(eq(schema.organizationMemberships.userId, userId), membershipIsNotVendor));

  return rows.filter((row) => hasCapability(row.role, "provider_credentials:write"));
}

export async function listCanvaOauthConsentConnections(
  userId: string,
): Promise<CanvaOauthConsentConnection[]> {
  const rows = await db
    .select({
      connectionId: schema.canvaConnections.id,
      displayName: schema.canvaConnections.displayName,
      enabled: schema.canvaConnections.enabled,
      organizationId: schema.organizations.id,
      organizationName: schema.organizations.name,
      organizationSlug: schema.organizations.slug,
      projectId: schema.projects.id,
      projectName: schema.projects.name,
      role: schema.organizationMemberships.role,
    })
    .from(schema.organizationMemberships)
    .innerJoin(
      schema.organizations,
      eq(schema.organizationMemberships.organizationId, schema.organizations.id),
    )
    .innerJoin(
      schema.canvaConnections,
      eq(schema.canvaConnections.organizationId, schema.organizations.id),
    )
    .leftJoin(schema.projects, eq(schema.canvaConnections.projectId, schema.projects.id))
    .where(and(eq(schema.organizationMemberships.userId, userId), membershipIsNotVendor));

  return rows;
}

export function buildCanvaOauthRedirect(input: {
  redirectUri: string;
  code?: string;
  state?: string;
  error?: string;
  errorDescription?: string;
}): string {
  const redirectUrl = new URL(input.redirectUri);
  if (input.error) {
    redirectUrl.searchParams.set("error", input.error);
    if (input.errorDescription) {
      redirectUrl.searchParams.set("error_description", input.errorDescription);
    }
  } else if (input.code) {
    redirectUrl.searchParams.set("code", input.code);
  }

  if (input.state) {
    redirectUrl.searchParams.set("state", input.state);
  }

  return redirectUrl.toString();
}
