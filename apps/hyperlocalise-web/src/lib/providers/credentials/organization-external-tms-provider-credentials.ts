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
import { canUseExternalTms, requireExternalTms } from "@/lib/flags/external-tms-access";
import { and, desc, eq, inArray, ne, sql } from "drizzle-orm";
import { z } from "zod";

import { assertCapability } from "@/api/auth/policy";
import { db, schema, type DatabaseClient } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  decryptProviderCredential,
  encryptProviderCredential,
  maskProviderCredentialSuffix,
  unwrapProviderCredentialCrypto,
  type EncryptedProviderCredential,
} from "@/lib/security/provider-credential-crypto";
import { assertProviderUrlResolvable } from "@/lib/providers/shared/provider-url-resolve";
import { normalizeProviderBaseUrl } from "@/lib/providers/shared/provider-url-safety";
import { resolvePhraseBaseUrl } from "@/lib/providers/adapters/phrase/phrase-api";
import { resolvePhraseTmsBaseUrl } from "@/lib/providers/adapters/phrase/phrase-tms-api";

export type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import {
  API_TOKEN_AUTH_MODE,
  crowdinUsesPerUserAuth,
  OAUTH_AUTH_MODE,
  PAT_AUTH_MODE,
  type ExternalTmsProviderCredentialListItem,
  type ExternalTmsProviderCredentialSummary,
} from "@/lib/providers/contracts/external-tms-provider-credential";
export {
  API_TOKEN_AUTH_MODE,
  crowdinUsesPerUserAuth,
  OAUTH_AUTH_MODE,
  PAT_AUTH_MODE,
  type ExternalTmsProviderCredentialListItem,
  type ExternalTmsProviderCredentialSummary,
} from "@/lib/providers/contracts/external-tms-provider-credential";
export const CROWDIN_OAUTH_TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
export const PHRASE_OAUTH_TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;
export const LOKALISE_OAUTH_TOKEN_REFRESH_BUFFER_MS = 5 * 60 * 1000;

type OrganizationExternalTmsProviderCredential =
  typeof schema.organizationExternalTmsProviderCredentials.$inferSelect;

export type ExternalTmsCredential = Omit<
  OrganizationExternalTmsProviderCredential,
  "authMode" | "oauthExpiresAt" | "externalOrganizationId"
> &
  Partial<
    Pick<
      OrganizationExternalTmsProviderCredential,
      "authMode" | "oauthExpiresAt" | "externalOrganizationId"
    >
  >;

async function runInDatabaseTransaction<T>(
  database: DatabaseClient | undefined,
  run: (tx: DatabaseClient) => Promise<T>,
): Promise<T> {
  if (database) return run(database);
  return db.transaction(run);
}

type OAuthClientMaterial = {
  clientId: string;
  clientSecret: string;
};

type ResolvedOAuthCredentialCrypto = {
  encrypted: EncryptedProviderCredential;
  maskedSecretSuffix: string;
  replacesOAuthClient: boolean;
};

async function resolveOAuthCredentialCryptoForUpsert(input: {
  organizationId: string;
  providerKind: ExternalTmsProviderKind;
  oauthClient?: OAuthClientMaterial;
  db: DatabaseClient;
}): Promise<ResolvedOAuthCredentialCrypto> {
  if (input.oauthClient) {
    const secretMaterial = JSON.stringify({
      clientId: input.oauthClient.clientId,
      clientSecret: input.oauthClient.clientSecret,
    });
    return {
      encrypted: unwrapProviderCredentialCrypto(encryptProviderCredential(secretMaterial)),
      maskedSecretSuffix: "oauth",
      replacesOAuthClient: true,
    };
  }

  const [existing] = await input.db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, input.providerKind),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error(`${input.providerKind}_oauth_client_required`);
  }

  return {
    encrypted: {
      algorithm: existing.encryptionAlgorithm,
      ciphertext: existing.ciphertext,
      iv: existing.iv,
      authTag: existing.authTag,
      keyVersion: existing.keyVersion,
    } satisfies EncryptedProviderCredential,
    maskedSecretSuffix: existing.maskedSecretSuffix,
    replacesOAuthClient: false,
  };
}

async function invalidateCrowdinUserConnectionsOnCredentialAuthModeChange(
  database: DatabaseClient,
  input: {
    organizationId: string;
    nextAuthMode: typeof OAUTH_AUTH_MODE | typeof PAT_AUTH_MODE;
  },
) {
  const [existingCredential] = await database
    .select({
      id: schema.organizationExternalTmsProviderCredentials.id,
      authMode: schema.organizationExternalTmsProviderCredentials.authMode,
    })
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, "crowdin"),
      ),
    )
    .limit(1);

  if (
    !existingCredential ||
    existingCredential.authMode === input.nextAuthMode ||
    (existingCredential.authMode !== OAUTH_AUTH_MODE &&
      existingCredential.authMode !== PAT_AUTH_MODE)
  ) {
    return 0;
  }

  const result = await database
    .delete(schema.crowdinUserConnections)
    .where(eq(schema.crowdinUserConnections.providerCredentialId, existingCredential.id));

  return Number(result.rowCount ?? 0);
}

const crowdinOAuthTokenBundleSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenType: z.string().min(1).default("bearer"),
  expiresAt: z.string().datetime(),
});

export type CrowdinOAuthTokenBundle = z.infer<typeof crowdinOAuthTokenBundleSchema>;

const crowdinOAuthClientMaterialSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});

export type CrowdinOAuthClientMaterial = z.infer<typeof crowdinOAuthClientMaterialSchema>;

const phraseOAuthTokenBundleSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenType: z.string().min(1).default("Bearer"),
  expiresAt: z.string().datetime(),
});

export type PhraseOAuthTokenBundle = z.infer<typeof phraseOAuthTokenBundleSchema>;

const phraseOAuthClientMaterialSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});

export type PhraseOAuthClientMaterial = z.infer<typeof phraseOAuthClientMaterialSchema>;

const lokaliseOAuthTokenBundleSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
  tokenType: z.string().min(1).default("Bearer"),
  expiresAt: z.string().datetime(),
});

export type LokaliseOAuthTokenBundle = z.infer<typeof lokaliseOAuthTokenBundleSchema>;

const lokaliseOAuthClientMaterialSchema = z.object({
  clientId: z.string().min(1),
  clientSecret: z.string().min(1),
});

export type LokaliseOAuthClientMaterial = z.infer<typeof lokaliseOAuthClientMaterialSchema>;

export function assertExternalTmsCredentialAdmin(role: OrganizationMembershipRole) {
  assertCapability(role, "provider_credentials:write");
}

function summarizeExternalCredential(
  credential: typeof schema.organizationExternalTmsProviderCredentials.$inferSelect,
): ExternalTmsProviderCredentialSummary {
  return {
    id: credential.id,
    providerKind: credential.providerKind as ExternalTmsProviderKind,
    displayName: credential.displayName,
    authMode: credential.authMode,
    region: credential.region,
    baseUrl: credential.baseUrl,
    oauthExpiresAt: credential.oauthExpiresAt?.toISOString() ?? null,
    validationStatus: credential.validationStatus,
    validationMessage: credential.validationMessage,
    lastValidatedAt: credential.lastValidatedAt?.toISOString() ?? null,
    maskedSecretSuffix: credential.maskedSecretSuffix,
    createdAt: credential.createdAt.toISOString(),
    updatedAt: credential.updatedAt.toISOString(),
  };
}

export async function listOrganizationExternalTmsProviderCredentialSummaries(
  organizationId: string,
): Promise<ExternalTmsProviderCredentialSummary[]> {
  const credentials = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId));

  if (credentials.length && !(await canUseExternalTms(organizationId))) return [];
  return credentials.map(summarizeExternalCredential);
}

/** The TMSs whose credential is saved, also while the organization may not use them. */
export async function listSavedExternalTmsProviderKinds(
  organizationId: string,
): Promise<ExternalTmsProviderKind[]> {
  const credentials = await db
    .select({ providerKind: schema.organizationExternalTmsProviderCredentials.providerKind })
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId));
  return credentials.map(({ providerKind }) => providerKind);
}

/**
 * Returns the single active TMS credential for an org. When legacy rows exist,
 * the most recently updated credential wins.
 */
export async function getActiveOrganizationExternalTmsProviderCredential(
  organizationId: string,
): Promise<ExternalTmsProviderCredentialSummary | null> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(organizationId);
  return credential ? summarizeExternalCredential(credential) : null;
}

export async function getActiveOrganizationExternalTmsProviderCredentialRow(
  organizationId: string,
): Promise<OrganizationExternalTmsProviderCredential | null> {
  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId))
    .orderBy(desc(schema.organizationExternalTmsProviderCredentials.updatedAt))
    .limit(1);

  return credential && (await canUseExternalTms(organizationId)) ? credential : null;
}

export async function listOrganizationExternalTmsProviderCredentialDetails(
  organizationId: string,
): Promise<ExternalTmsProviderCredentialListItem[]> {
  const credentials = await listOrganizationExternalTmsProviderCredentialSummaries(organizationId);
  if (credentials.length === 0) {
    return [];
  }

  const providerKinds = credentials.map((c) => c.providerKind);

  const projectCounts = await db
    .select({
      providerKind: schema.projects.externalProviderKind,
      count: sql<number>`count(*)`.mapWith(Number),
    })
    .from(schema.projects)
    .where(
      and(
        eq(schema.projects.organizationId, organizationId),
        eq(schema.projects.source, "external_tms"),
        eq(schema.projects.isActive, true),
        inArray(schema.projects.externalProviderKind, providerKinds),
      ),
    )
    .groupBy(schema.projects.externalProviderKind);

  const projectCountByProvider = Object.fromEntries(
    projectCounts.map((row) => [row.providerKind, row.count]),
  ) as Record<string, number>;

  const { getTmsProviderCapability } =
    await import("@/lib/providers/capabilities/tms-capabilities");

  return credentials.map((credential) => ({
    ...credential,
    lastSuccessfulSyncAt: null,
    projectCount: projectCountByProvider[credential.providerKind] ?? 0,
    capabilities: getTmsProviderCapability(credential.providerKind).capabilities,
  }));
}

export async function getOrganizationExternalTmsProviderCredentialSummaryById(
  organizationId: string,
  credentialId: string,
) {
  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.id, credentialId),
      ),
    )
    .limit(1);

  return credential && (await canUseExternalTms(organizationId))
    ? summarizeExternalCredential(credential)
    : null;
}

export async function getOrganizationExternalTmsProviderCredentialSummary(
  organizationId: string,
  providerKind: ExternalTmsProviderKind,
) {
  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, providerKind),
      ),
    )
    .limit(1);

  return credential && (await canUseExternalTms(organizationId))
    ? summarizeExternalCredential(credential)
    : null;
}

export async function upsertOrganizationExternalTmsProviderCredential(input: {
  organizationId: string;
  userId: string;
  role: OrganizationMembershipRole;
  providerKind: ExternalTmsProviderKind;
  displayName: string;
  secretMaterial: string;
  region?: string | null;
  baseUrl?: string | null;
  db?: DatabaseClient;
}) {
  assertExternalTmsCredentialAdmin(input.role);

  const now = new Date();
  const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential(input.secretMaterial));
  const baseUrl = await normalizeExternalTmsCredentialBaseUrl({
    providerKind: input.providerKind,
    region: input.region ?? null,
    baseUrl: input.baseUrl ?? null,
  });

  const credential = await runInDatabaseTransaction(input.db, async (tx) => {
    await tx
      .delete(schema.organizationExternalTmsProviderCredentials)
      .where(
        and(
          eq(
            schema.organizationExternalTmsProviderCredentials.organizationId,
            input.organizationId,
          ),
          ne(schema.organizationExternalTmsProviderCredentials.providerKind, input.providerKind),
        ),
      );

    const [row] = await tx
      .insert(schema.organizationExternalTmsProviderCredentials)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        providerKind: input.providerKind,
        displayName: input.displayName,
        authMode: API_TOKEN_AUTH_MODE,
        region: input.region ?? null,
        baseUrl,
        oauthExpiresAt: null,
        validationStatus: "unvalidated",
        encryptionAlgorithm: encrypted.algorithm,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        maskedSecretSuffix: maskProviderCredentialSuffix(input.secretMaterial),
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationExternalTmsProviderCredentials.organizationId,
          schema.organizationExternalTmsProviderCredentials.providerKind,
        ],
        set: {
          updatedByUserId: input.userId,
          displayName: input.displayName,
          authMode: API_TOKEN_AUTH_MODE,
          region: input.region ?? null,
          baseUrl,
          oauthExpiresAt: null,
          validationStatus: "unvalidated",
          validationMessage: null,
          lastValidatedAt: null,
          encryptionAlgorithm: encrypted.algorithm,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          maskedSecretSuffix: maskProviderCredentialSuffix(input.secretMaterial),
          updatedAt: now,
        },
      })
      .returning();

    return row;
  });

  return credential;
}

export async function upsertCrowdinOAuthProviderCredential(input: {
  organizationId: string;
  userId: string;
  role: OrganizationMembershipRole;
  displayName: string;
  oauthClient?: CrowdinOAuthClientMaterial;
  tokenBundle?: CrowdinOAuthTokenBundle;
  baseUrl?: string | null;
  db?: DatabaseClient;
}) {
  assertExternalTmsCredentialAdmin(input.role);

  const now = new Date();
  const oauthClient = input.oauthClient ?? input.tokenBundle;
  const baseUrl = await normalizeExternalTmsCredentialBaseUrl({
    providerKind: "crowdin",
    region: null,
    baseUrl: input.baseUrl ?? null,
  });

  const credential = await runInDatabaseTransaction(input.db, async (tx) => {
    await invalidateCrowdinUserConnectionsOnCredentialAuthModeChange(tx, {
      organizationId: input.organizationId,
      nextAuthMode: OAUTH_AUTH_MODE,
    });

    const { encrypted, maskedSecretSuffix, replacesOAuthClient } =
      await resolveOAuthCredentialCryptoForUpsert({
        organizationId: input.organizationId,
        providerKind: "crowdin",
        oauthClient,
        db: tx,
      });

    await tx
      .delete(schema.organizationExternalTmsProviderCredentials)
      .where(
        and(
          eq(
            schema.organizationExternalTmsProviderCredentials.organizationId,
            input.organizationId,
          ),
          ne(schema.organizationExternalTmsProviderCredentials.providerKind, "crowdin"),
        ),
      );

    const credentialReplacementFields = replacesOAuthClient
      ? {
          authMode: OAUTH_AUTH_MODE,
          oauthExpiresAt: null,
          validationStatus: "unvalidated" as const,
          validationMessage: null,
          lastValidatedAt: null,
          encryptionAlgorithm: encrypted.algorithm,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          maskedSecretSuffix,
        }
      : {};

    const [row] = await tx
      .insert(schema.organizationExternalTmsProviderCredentials)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        providerKind: "crowdin",
        displayName: input.displayName,
        authMode: OAUTH_AUTH_MODE,
        region: null,
        baseUrl,
        oauthExpiresAt: null,
        validationStatus: "unvalidated",
        encryptionAlgorithm: encrypted.algorithm,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        maskedSecretSuffix,
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationExternalTmsProviderCredentials.organizationId,
          schema.organizationExternalTmsProviderCredentials.providerKind,
        ],
        set: {
          updatedByUserId: input.userId,
          displayName: input.displayName,
          authMode: OAUTH_AUTH_MODE,
          region: null,
          baseUrl,
          updatedAt: now,
          ...credentialReplacementFields,
        },
      })
      .returning();

    return row;
  });

  return credential;
}

const CROWDIN_PAT_ORG_PLACEHOLDER = JSON.stringify({ kind: "crowdin_pat" });

export async function upsertCrowdinPatProviderCredential(input: {
  organizationId: string;
  userId: string;
  role: OrganizationMembershipRole;
  displayName: string;
  baseUrl?: string | null;
  db?: DatabaseClient;
}) {
  assertExternalTmsCredentialAdmin(input.role);

  const now = new Date();
  const baseUrl = await normalizeExternalTmsCredentialBaseUrl({
    providerKind: "crowdin",
    region: null,
    baseUrl: input.baseUrl ?? null,
  });

  const credential = await runInDatabaseTransaction(input.db, async (tx) => {
    await invalidateCrowdinUserConnectionsOnCredentialAuthModeChange(tx, {
      organizationId: input.organizationId,
      nextAuthMode: PAT_AUTH_MODE,
    });

    const encrypted = unwrapProviderCredentialCrypto(
      encryptProviderCredential(CROWDIN_PAT_ORG_PLACEHOLDER),
    );

    await tx
      .delete(schema.organizationExternalTmsProviderCredentials)
      .where(
        and(
          eq(
            schema.organizationExternalTmsProviderCredentials.organizationId,
            input.organizationId,
          ),
          ne(schema.organizationExternalTmsProviderCredentials.providerKind, "crowdin"),
        ),
      );

    const [row] = await tx
      .insert(schema.organizationExternalTmsProviderCredentials)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        providerKind: "crowdin",
        displayName: input.displayName,
        authMode: PAT_AUTH_MODE,
        region: null,
        baseUrl,
        oauthExpiresAt: null,
        validationStatus: "unvalidated",
        encryptionAlgorithm: encrypted.algorithm,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        maskedSecretSuffix: "pat",
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationExternalTmsProviderCredentials.organizationId,
          schema.organizationExternalTmsProviderCredentials.providerKind,
        ],
        set: {
          updatedByUserId: input.userId,
          displayName: input.displayName,
          authMode: PAT_AUTH_MODE,
          region: null,
          baseUrl,
          oauthExpiresAt: null,
          validationStatus: "unvalidated",
          validationMessage: null,
          lastValidatedAt: null,
          updatedAt: now,
          encryptionAlgorithm: encrypted.algorithm,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          maskedSecretSuffix: "pat",
        },
      })
      .returning();

    return row;
  });

  return credential;
}

export async function upsertPhraseOAuthProviderCredential(input: {
  organizationId: string;
  userId: string;
  role: OrganizationMembershipRole;
  displayName: string;
  oauthClient?: PhraseOAuthClientMaterial;
  baseUrl?: string | null;
  db?: DatabaseClient;
}) {
  assertExternalTmsCredentialAdmin(input.role);

  const now = new Date();
  const baseUrl = await normalizePhraseOAuthCredentialBaseUrl(input.baseUrl ?? null);

  const credential = await runInDatabaseTransaction(input.db, async (tx) => {
    const { encrypted, maskedSecretSuffix, replacesOAuthClient } =
      await resolveOAuthCredentialCryptoForUpsert({
        organizationId: input.organizationId,
        providerKind: "phrase",
        oauthClient: input.oauthClient,
        db: tx,
      });

    await tx
      .delete(schema.organizationExternalTmsProviderCredentials)
      .where(
        and(
          eq(
            schema.organizationExternalTmsProviderCredentials.organizationId,
            input.organizationId,
          ),
          ne(schema.organizationExternalTmsProviderCredentials.providerKind, "phrase"),
        ),
      );

    const credentialReplacementFields = replacesOAuthClient
      ? {
          authMode: OAUTH_AUTH_MODE,
          oauthExpiresAt: null,
          validationStatus: "unvalidated" as const,
          validationMessage: null,
          lastValidatedAt: null,
          encryptionAlgorithm: encrypted.algorithm,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          maskedSecretSuffix,
        }
      : {};

    const [row] = await tx
      .insert(schema.organizationExternalTmsProviderCredentials)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        providerKind: "phrase",
        displayName: input.displayName,
        authMode: OAUTH_AUTH_MODE,
        region: null,
        baseUrl,
        oauthExpiresAt: null,
        validationStatus: "unvalidated",
        encryptionAlgorithm: encrypted.algorithm,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        maskedSecretSuffix,
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationExternalTmsProviderCredentials.organizationId,
          schema.organizationExternalTmsProviderCredentials.providerKind,
        ],
        set: {
          updatedByUserId: input.userId,
          displayName: input.displayName,
          region: null,
          baseUrl,
          updatedAt: now,
          ...credentialReplacementFields,
        },
      })
      .returning();

    return row;
  });

  return credential;
}

export async function upsertLokaliseOAuthProviderCredential(input: {
  organizationId: string;
  userId: string;
  role: OrganizationMembershipRole;
  displayName: string;
  oauthClient?: LokaliseOAuthClientMaterial;
  baseUrl?: string | null;
  db?: DatabaseClient;
}) {
  assertExternalTmsCredentialAdmin(input.role);

  const now = new Date();
  const baseUrl = await normalizeExternalTmsCredentialBaseUrl({
    providerKind: "lokalise",
    region: null,
    baseUrl: input.baseUrl ?? null,
  });

  const credential = await runInDatabaseTransaction(input.db, async (tx) => {
    const { encrypted, maskedSecretSuffix, replacesOAuthClient } =
      await resolveOAuthCredentialCryptoForUpsert({
        organizationId: input.organizationId,
        providerKind: "lokalise",
        oauthClient: input.oauthClient,
        db: tx,
      });

    await tx
      .delete(schema.organizationExternalTmsProviderCredentials)
      .where(
        and(
          eq(
            schema.organizationExternalTmsProviderCredentials.organizationId,
            input.organizationId,
          ),
          ne(schema.organizationExternalTmsProviderCredentials.providerKind, "lokalise"),
        ),
      );

    const credentialReplacementFields = replacesOAuthClient
      ? {
          authMode: OAUTH_AUTH_MODE,
          oauthExpiresAt: null,
          validationStatus: "unvalidated" as const,
          validationMessage: null,
          lastValidatedAt: null,
          encryptionAlgorithm: encrypted.algorithm,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          maskedSecretSuffix,
        }
      : {};

    const [row] = await tx
      .insert(schema.organizationExternalTmsProviderCredentials)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        providerKind: "lokalise",
        displayName: input.displayName,
        authMode: OAUTH_AUTH_MODE,
        region: null,
        baseUrl,
        oauthExpiresAt: null,
        validationStatus: "unvalidated",
        encryptionAlgorithm: encrypted.algorithm,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        maskedSecretSuffix,
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationExternalTmsProviderCredentials.organizationId,
          schema.organizationExternalTmsProviderCredentials.providerKind,
        ],
        set: {
          updatedByUserId: input.userId,
          displayName: input.displayName,
          region: null,
          baseUrl,
          updatedAt: now,
          ...credentialReplacementFields,
        },
      })
      .returning();

    return row;
  });

  return credential;
}

type CredentialCryptoFields = Pick<
  ExternalTmsCredential,
  "encryptionAlgorithm" | "keyVersion" | "ciphertext" | "iv" | "authTag"
>;

export function decryptCrowdinOAuthTokenBundle(
  credential: CredentialCryptoFields,
): CrowdinOAuthTokenBundle {
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
  const parsed = crowdinOAuthTokenBundleSchema.safeParse(safeJsonParse(secretMaterial));
  if (!parsed.success) {
    throw new Error("crowdin_oauth_token_invalid");
  }

  return parsed.data;
}

export function decryptPhraseOAuthTokenBundle(
  credential: CredentialCryptoFields,
): PhraseOAuthTokenBundle {
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
  const parsed = phraseOAuthTokenBundleSchema.safeParse(safeJsonParse(secretMaterial));
  if (!parsed.success) {
    throw new Error("phrase_oauth_token_invalid");
  }

  return parsed.data;
}

export function decryptLokaliseOAuthTokenBundle(
  credential: CredentialCryptoFields,
): LokaliseOAuthTokenBundle {
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
  const parsed = lokaliseOAuthTokenBundleSchema.safeParse(safeJsonParse(secretMaterial));
  if (!parsed.success) {
    throw new Error("lokalise_oauth_token_invalid");
  }

  return parsed.data;
}

function decryptCrowdinOAuthClientMaterial(
  credential: CredentialCryptoFields,
): CrowdinOAuthClientMaterial {
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
  const raw = safeJsonParse(secretMaterial);
  const clientMaterial = crowdinOAuthClientMaterialSchema.safeParse(raw);
  if (clientMaterial.success) {
    return clientMaterial.data;
  }

  const tokenBundle = crowdinOAuthTokenBundleSchema.safeParse(raw);
  if (tokenBundle.success) {
    return {
      clientId: tokenBundle.data.clientId,
      clientSecret: tokenBundle.data.clientSecret,
    };
  }

  throw new Error("crowdin_oauth_client_invalid");
}

function decryptPhraseOAuthClientMaterial(
  credential: CredentialCryptoFields,
): PhraseOAuthClientMaterial {
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
  const raw = safeJsonParse(secretMaterial);
  const clientMaterial = phraseOAuthClientMaterialSchema.safeParse(raw);
  if (clientMaterial.success) {
    return clientMaterial.data;
  }

  const tokenBundle = phraseOAuthTokenBundleSchema.safeParse(raw);
  if (tokenBundle.success) {
    return {
      clientId: tokenBundle.data.clientId,
      clientSecret: tokenBundle.data.clientSecret,
    };
  }

  throw new Error("phrase_oauth_client_invalid");
}

function decryptLokaliseOAuthClientMaterial(
  credential: CredentialCryptoFields,
): LokaliseOAuthClientMaterial {
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
  const raw = safeJsonParse(secretMaterial);
  const clientMaterial = lokaliseOAuthClientMaterialSchema.safeParse(raw);
  if (clientMaterial.success) {
    return clientMaterial.data;
  }

  const tokenBundle = lokaliseOAuthTokenBundleSchema.safeParse(raw);
  if (tokenBundle.success) {
    return {
      clientId: tokenBundle.data.clientId,
      clientSecret: tokenBundle.data.clientSecret,
    };
  }

  throw new Error("lokalise_oauth_client_invalid");
}

export function isCrowdinOAuthAccessTokenFresh(tokenBundle: CrowdinOAuthTokenBundle) {
  return (
    new Date(tokenBundle.expiresAt).getTime() - Date.now() > CROWDIN_OAUTH_TOKEN_REFRESH_BUFFER_MS
  );
}

export function isPhraseOAuthAccessTokenFresh(tokenBundle: PhraseOAuthTokenBundle) {
  return (
    new Date(tokenBundle.expiresAt).getTime() - Date.now() > PHRASE_OAUTH_TOKEN_REFRESH_BUFFER_MS
  );
}

export function isLokaliseOAuthAccessTokenFresh(tokenBundle: LokaliseOAuthTokenBundle) {
  return (
    new Date(tokenBundle.expiresAt).getTime() - Date.now() > LOKALISE_OAUTH_TOKEN_REFRESH_BUFFER_MS
  );
}

export function formatPhraseOAuthAuthorizationSecret(tokenBundle: PhraseOAuthTokenBundle) {
  const tokenType = tokenBundle.tokenType.trim() || "Bearer";
  return `${tokenType} ${tokenBundle.accessToken}`;
}

export function formatLokaliseOAuthAuthorizationSecret(tokenBundle: LokaliseOAuthTokenBundle) {
  const tokenType = tokenBundle.tokenType.trim() || "Bearer";
  return `${tokenType} ${tokenBundle.accessToken}`;
}

export async function resolveExternalTmsSecretMaterial(input: {
  credential: ExternalTmsCredential;
  fetchFn?: typeof fetch;
}) {
  await requireExternalTms(input.credential.organizationId);
  const secretMaterial = unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: input.credential.encryptionAlgorithm,
      keyVersion: input.credential.keyVersion,
      ciphertext: input.credential.ciphertext,
      iv: input.credential.iv,
      authTag: input.credential.authTag,
    }),
  );

  if (
    input.credential.providerKind === "crowdin" &&
    input.credential.authMode === API_TOKEN_AUTH_MODE
  ) {
    throw new Error("crowdin_legacy_api_token_deprecated");
  }

  if (
    input.credential.providerKind !== "crowdin" ||
    !crowdinUsesPerUserAuth(input.credential.authMode)
  ) {
    if (
      input.credential.providerKind === "phrase" &&
      input.credential.authMode === OAUTH_AUTH_MODE
    ) {
      throw new Error("phrase_user_connection_required");
    }
    if (
      input.credential.providerKind === "lokalise" &&
      input.credential.authMode === OAUTH_AUTH_MODE
    ) {
      throw new Error("lokalise_user_connection_required");
    }

    return secretMaterial;
  }

  throw new Error("crowdin_user_connection_required");
}

export async function resolveDeprecatedCrowdinOAuthSecretMaterial(input: {
  credential: ExternalTmsCredential;
  fetchFn?: typeof fetch;
}) {
  const tokenBundle = decryptCrowdinOAuthTokenBundle(input.credential);
  if (isCrowdinOAuthAccessTokenFresh(tokenBundle)) {
    return tokenBundle.accessToken;
  }

  return db.transaction(async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${[
        "crowdin_oauth_refresh",
        input.credential.id,
      ].join(":")}, 0))`,
    );

    const [freshCredential] = await tx
      .select()
      .from(schema.organizationExternalTmsProviderCredentials)
      .where(eq(schema.organizationExternalTmsProviderCredentials.id, input.credential.id))
      .limit(1);

    if (!freshCredential) {
      throw new Error("provider_credential_not_found");
    }

    const lockedTokenBundle = decryptCrowdinOAuthTokenBundle(freshCredential);
    if (isCrowdinOAuthAccessTokenFresh(lockedTokenBundle)) {
      return lockedTokenBundle.accessToken;
    }

    const refreshed = await refreshCrowdinOAuthToken({
      tokenBundle: lockedTokenBundle,
      fetchFn: input.fetchFn,
    });
    const encrypted = unwrapProviderCredentialCrypto(
      encryptProviderCredential(JSON.stringify(refreshed)),
    );

    await tx
      .update(schema.organizationExternalTmsProviderCredentials)
      .set({
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        encryptionAlgorithm: encrypted.algorithm,
        keyVersion: encrypted.keyVersion,
        oauthExpiresAt: new Date(refreshed.expiresAt),
        updatedAt: new Date(),
      })
      .where(eq(schema.organizationExternalTmsProviderCredentials.id, input.credential.id));

    return refreshed.accessToken;
  });
}

export async function refreshCrowdinOAuthToken(input: {
  tokenBundle: CrowdinOAuthTokenBundle;
  fetchFn?: typeof fetch;
}): Promise<CrowdinOAuthTokenBundle> {
  const response = await (input.fetchFn ?? fetch)("https://accounts.crowdin.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: input.tokenBundle.clientId,
      client_secret: input.tokenBundle.clientSecret,
      refresh_token: input.tokenBundle.refreshToken,
    }),
    redirect: "error",
  });

  if (!response.ok) {
    throw new Error("crowdin_oauth_refresh_failed");
  }

  const body = await response.json();
  return mapCrowdinOAuthTokenResponse(body, {
    clientId: input.tokenBundle.clientId,
    clientSecret: input.tokenBundle.clientSecret,
  });
}

export async function refreshPhraseOAuthToken(input: {
  tokenBundle: PhraseOAuthTokenBundle;
  baseUrl?: string | null;
  fetchFn?: typeof fetch;
}): Promise<PhraseOAuthTokenBundle> {
  const body = new URLSearchParams({
    grant_type: "refresh_token",
    client_id: input.tokenBundle.clientId,
    client_secret: input.tokenBundle.clientSecret,
    refresh_token: input.tokenBundle.refreshToken,
  });

  const response = await (input.fetchFn ?? fetch)(
    `${resolvePhraseTmsBaseUrl({ baseUrl: input.baseUrl })}/oauth/token`,
    {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body,
      redirect: "error",
    },
  );

  if (!response.ok) {
    throw new Error("phrase_oauth_refresh_failed");
  }

  const responseBody = await response.json();
  return mapPhraseOAuthTokenResponse(responseBody, {
    clientId: input.tokenBundle.clientId,
    clientSecret: input.tokenBundle.clientSecret,
    refreshToken: input.tokenBundle.refreshToken,
  });
}

export async function refreshLokaliseOAuthToken(input: {
  tokenBundle: LokaliseOAuthTokenBundle;
  fetchFn?: typeof fetch;
}): Promise<LokaliseOAuthTokenBundle> {
  const response = await (input.fetchFn ?? fetch)("https://app.lokalise.com/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      grant_type: "refresh_token",
      client_id: input.tokenBundle.clientId,
      client_secret: input.tokenBundle.clientSecret,
      refresh_token: input.tokenBundle.refreshToken,
    }),
    redirect: "error",
  });

  if (!response.ok) {
    throw new Error("lokalise_oauth_refresh_failed");
  }

  const responseBody = await response.json();
  return mapLokaliseOAuthTokenResponse(responseBody, {
    clientId: input.tokenBundle.clientId,
    clientSecret: input.tokenBundle.clientSecret,
    refreshToken: input.tokenBundle.refreshToken,
  });
}

export function getCrowdinOAuthClientFromCredential(credential: ExternalTmsCredential) {
  if (credential.providerKind !== "crowdin" || credential.authMode !== OAUTH_AUTH_MODE) {
    throw new Error("crowdin_oauth_credential_required");
  }

  return decryptCrowdinOAuthClientMaterial(credential);
}

export function getPhraseOAuthClientFromCredential(credential: ExternalTmsCredential) {
  if (credential.providerKind !== "phrase" || credential.authMode !== OAUTH_AUTH_MODE) {
    throw new Error("phrase_oauth_credential_required");
  }

  return decryptPhraseOAuthClientMaterial(credential);
}

export function getLokaliseOAuthClientFromCredential(credential: ExternalTmsCredential) {
  if (credential.providerKind !== "lokalise" || credential.authMode !== OAUTH_AUTH_MODE) {
    throw new Error("lokalise_oauth_credential_required");
  }

  return decryptLokaliseOAuthClientMaterial(credential);
}

export function mapCrowdinOAuthTokenResponse(
  body: unknown,
  client: { clientId: string; clientSecret: string },
): CrowdinOAuthTokenBundle {
  const parsed = z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().min(1),
      token_type: z.string().min(1).default("bearer"),
      expires_in: z.number().positive(),
    })
    .safeParse(body);

  if (!parsed.success) {
    throw new Error("crowdin_oauth_token_response_invalid");
  }

  return {
    clientId: client.clientId,
    clientSecret: client.clientSecret,
    accessToken: parsed.data.access_token,
    refreshToken: parsed.data.refresh_token,
    tokenType: parsed.data.token_type,
    expiresAt: new Date(Date.now() + parsed.data.expires_in * 1000).toISOString(),
  };
}

export function mapPhraseOAuthTokenResponse(
  body: unknown,
  client: { clientId: string; clientSecret: string; refreshToken?: string },
): PhraseOAuthTokenBundle {
  const parsed = z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().min(1).optional(),
      token_type: z.string().min(1).default("Bearer"),
      expires_in: z.number().positive(),
    })
    .safeParse(body);

  if (!parsed.success) {
    throw new Error("phrase_oauth_token_response_invalid");
  }

  const refreshToken = parsed.data.refresh_token ?? client.refreshToken;
  if (!refreshToken) {
    throw new Error("phrase_oauth_token_response_invalid");
  }

  return {
    clientId: client.clientId,
    clientSecret: client.clientSecret,
    accessToken: parsed.data.access_token,
    refreshToken,
    tokenType: parsed.data.token_type,
    expiresAt: new Date(Date.now() + parsed.data.expires_in * 1000).toISOString(),
  };
}

export function mapLokaliseOAuthTokenResponse(
  body: unknown,
  client: { clientId: string; clientSecret: string; refreshToken?: string },
): LokaliseOAuthTokenBundle {
  const parsed = z
    .object({
      access_token: z.string().min(1),
      refresh_token: z.string().min(1).optional(),
      token_type: z.string().min(1).default("Bearer"),
      expires_in: z.number().positive(),
    })
    .safeParse(body);

  if (!parsed.success) {
    throw new Error("lokalise_oauth_token_response_invalid");
  }

  const refreshToken = parsed.data.refresh_token ?? client.refreshToken;
  if (!refreshToken) {
    throw new Error("lokalise_oauth_token_response_invalid");
  }

  return {
    clientId: client.clientId,
    clientSecret: client.clientSecret,
    accessToken: parsed.data.access_token,
    refreshToken,
    tokenType: parsed.data.token_type,
    expiresAt: new Date(Date.now() + parsed.data.expires_in * 1000).toISOString(),
  };
}

async function normalizeExternalTmsCredentialBaseUrl(input: {
  providerKind: ExternalTmsProviderKind;
  region: string | null;
  baseUrl: string | null;
}) {
  if (!input.baseUrl?.trim()) return null;

  const defaultBaseUrl = getExternalTmsDefaultBaseUrl(input.providerKind, input.region);
  const normalized = normalizeProviderBaseUrl(input.baseUrl, defaultBaseUrl);
  if (!normalized) {
    throw new Error("provider_base_url_invalid");
  }

  await assertProviderUrlResolvable(normalized);
  return normalized;
}

async function normalizePhraseOAuthCredentialBaseUrl(baseUrl: string | null) {
  if (!baseUrl?.trim()) return null;

  const normalized = resolvePhraseTmsBaseUrl({ baseUrl });
  await assertProviderUrlResolvable(normalized);
  return normalized;
}

function getExternalTmsDefaultBaseUrl(
  providerKind: ExternalTmsProviderKind,
  region: string | null,
) {
  switch (providerKind) {
    case "crowdin":
      return "https://api.crowdin.com/api/v2";
    case "phrase":
      return resolvePhraseBaseUrl({ region });
    case "lokalise":
      return "https://api.lokalise.com/api2";
    case "smartling":
      return "https://api.smartling.com/auth-api/v2";
  }
}

export async function revealOrganizationExternalTmsProviderCredential(input: {
  organizationId: string;
  role: OrganizationMembershipRole;
  providerKind: ExternalTmsProviderKind;
}) {
  assertExternalTmsCredentialAdmin(input.role);

  const [credential] = await db
    .select()
    .from(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, input.providerKind),
      ),
    )
    .limit(1);

  if (!credential) return null;
  if (credential.providerKind === "crowdin" && crowdinUsesPerUserAuth(credential.authMode)) {
    throw new Error("crowdin_oauth_secret_unavailable");
  }
  if (credential.providerKind === "phrase" && credential.authMode === OAUTH_AUTH_MODE) {
    throw new Error("phrase_oauth_secret_unavailable");
  }
  if (credential.providerKind === "lokalise" && credential.authMode === OAUTH_AUTH_MODE) {
    throw new Error("lokalise_oauth_secret_unavailable");
  }

  return {
    summary: credential,
    secretMaterial: unwrapProviderCredentialCrypto(
      decryptProviderCredential({
        algorithm: credential.encryptionAlgorithm,
        keyVersion: credential.keyVersion,
        ciphertext: credential.ciphertext,
        iv: credential.iv,
        authTag: credential.authTag,
      }),
    ),
  };
}

function safeJsonParse(input: string): unknown {
  try {
    return JSON.parse(input);
  } catch {
    return null;
  }
}

export async function deleteOrganizationExternalTmsProviderCredential(input: {
  organizationId: string;
  role: OrganizationMembershipRole;
  providerKind: ExternalTmsProviderKind;
}): Promise<string | null> {
  assertExternalTmsCredentialAdmin(input.role);

  // Deactivate first: deleting the credential clears the projects' link to it, after
  // which no sync can find them. If the delete then fails, the next sync reactivates them.
  // Imported here so that loading this widely used module does not load job writes.
  const { externalTmsSyncService } =
    await import("@/lib/projects/external-tms/external-tms-sync-service");
  await externalTmsSyncService.deactivateAllProjectsForProvider({
    organizationId: input.organizationId,
    providerKind: input.providerKind,
  });

  const deleted = await db
    .delete(schema.organizationExternalTmsProviderCredentials)
    .where(
      and(
        eq(schema.organizationExternalTmsProviderCredentials.organizationId, input.organizationId),
        eq(schema.organizationExternalTmsProviderCredentials.providerKind, input.providerKind),
      ),
    )
    .returning({ id: schema.organizationExternalTmsProviderCredentials.id });

  return deleted[0]?.id ?? null;
}
