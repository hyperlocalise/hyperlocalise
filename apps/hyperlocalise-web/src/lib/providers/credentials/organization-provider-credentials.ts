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
import { withModelSettings } from "@/lib/providers/model-preferences";
import { and, desc, eq, sql } from "drizzle-orm";

import { assertCapability } from "@/api/auth/policy";
import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import { enqueueIntegrationConnectedActivity } from "@/lib/activity-log/integration-events";
import { db, schema } from "@/lib/database/client";
import type {
  LlmProvider,
  OrganizationLlmProviderCredential,
  OrganizationMembershipRole,
} from "@/lib/database/types";
import { isSupportedModelForProvider } from "@/lib/providers/shared/catalog";
import { chosenModels } from "@/lib/providers/shared/model-preferences";
import { validateProviderCredential } from "@/lib/providers/credentials/validation";
import {
  decryptProviderCredential,
  encryptProviderCredential,
  maskProviderCredentialSuffix,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

export type OrganizationProviderCredentialSummary = {
  organizationId: string;
  provider: LlmProvider;
  defaultModel: string;
  maskedApiKeySuffix: string;
  lastValidatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
};

export function assertProviderCredentialAdmin(role: OrganizationMembershipRole) {
  assertCapability(role, "provider_credentials:write");
}

async function getCredentialByOrganizationId(organizationId: string, provider?: LlmProvider) {
  const filters = [eq(schema.organizationLlmProviderCredentials.organizationId, organizationId)];
  if (provider) {
    filters.push(eq(schema.organizationLlmProviderCredentials.provider, provider));
  }
  const [credential] = await db
    .select()
    .from(schema.organizationLlmProviderCredentials)
    .where(and(...filters))
    .limit(1);

  return credential ?? null;
}

export async function listOrganizationProviderCredentialSummaries(organizationId: string) {
  const credentials = await db
    .select()
    .from(schema.organizationLlmProviderCredentials)
    .where(eq(schema.organizationLlmProviderCredentials.organizationId, organizationId))
    .orderBy(desc(schema.organizationLlmProviderCredentials.updatedAt));

  return credentials.map(summarizeCredential);
}

export async function getOrganizationProviderCredentialSummary(organizationId: string) {
  const credential = await getCredentialByOrganizationId(organizationId);

  if (!credential) {
    return null;
  }

  return summarizeCredential(credential);
}

function summarizeCredential(credential: OrganizationLlmProviderCredential) {
  return {
    organizationId: credential.organizationId,
    provider: credential.provider,
    defaultModel: credential.defaultModel,
    maskedApiKeySuffix: credential.maskedApiKeySuffix,
    lastValidatedAt: credential.lastValidatedAt,
    createdAt: credential.createdAt,
    updatedAt: credential.updatedAt,
  } satisfies OrganizationProviderCredentialSummary;
}

export async function upsertOrganizationProviderCredential(input: {
  organizationId: string;
  userId: string;
  provider: LlmProvider;
  apiKey: string;
  defaultModel: string;
}) {
  if (!isSupportedModelForProvider(input.provider, input.defaultModel)) {
    throw new Error("unsupported_provider_model");
  }

  await validateProviderCredential({
    provider: input.provider,
    apiKey: input.apiKey,
    model: input.defaultModel,
  });

  const now = new Date();
  const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential(input.apiKey));
  const [row] = await withModelSettings(input.organizationId, async (tx) =>
    tx
      .insert(schema.organizationLlmProviderCredentials)
      .values({
        organizationId: input.organizationId,
        createdByUserId: input.userId,
        updatedByUserId: input.userId,
        provider: input.provider,
        defaultModel: input.defaultModel,
        maskedApiKeySuffix: maskProviderCredentialSuffix(input.apiKey),
        encryptionAlgorithm: encrypted.algorithm,
        ciphertext: encrypted.ciphertext,
        iv: encrypted.iv,
        authTag: encrypted.authTag,
        keyVersion: encrypted.keyVersion,
        lastValidatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.organizationLlmProviderCredentials.organizationId,
          schema.organizationLlmProviderCredentials.provider,
        ],
        set: {
          updatedByUserId: input.userId,
          provider: input.provider,
          defaultModel: input.defaultModel,
          maskedApiKeySuffix: maskProviderCredentialSuffix(input.apiKey),
          encryptionAlgorithm: encrypted.algorithm,
          ciphertext: encrypted.ciphertext,
          iv: encrypted.iv,
          authTag: encrypted.authTag,
          keyVersion: encrypted.keyVersion,
          lastValidatedAt: now,
          updatedAt: now,
        },
      })
      .returning({
        organizationId: schema.organizationLlmProviderCredentials.organizationId,
        provider: schema.organizationLlmProviderCredentials.provider,
        defaultModel: schema.organizationLlmProviderCredentials.defaultModel,
        maskedApiKeySuffix: schema.organizationLlmProviderCredentials.maskedApiKeySuffix,
        lastValidatedAt: schema.organizationLlmProviderCredentials.lastValidatedAt,
        createdAt: schema.organizationLlmProviderCredentials.createdAt,
        updatedAt: schema.organizationLlmProviderCredentials.updatedAt,
        inserted: sql<boolean>`(xmax = 0)`,
      }),
  );

  const created = Boolean(row.inserted);
  if (created) {
    await enqueueIntegrationConnectedActivity({
      ...sessionActivityActor(input.userId),
      connectionId: `${input.organizationId}:${input.provider}`,
      integrationKind: input.provider,
      organizationId: input.organizationId,
    });
  }

  return {
    created,
    credential: {
      organizationId: row.organizationId,
      provider: row.provider,
      defaultModel: row.defaultModel,
      maskedApiKeySuffix: row.maskedApiKeySuffix,
      lastValidatedAt: row.lastValidatedAt,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    } satisfies OrganizationProviderCredentialSummary,
  };
}

export async function revealOrganizationProviderCredential(input: {
  organizationId: string;
  role: OrganizationMembershipRole;
}) {
  assertProviderCredentialAdmin(input.role);

  const credential = await getCredentialByOrganizationId(input.organizationId);
  if (!credential) {
    return null;
  }

  return {
    summary: summarizeCredential(credential),
    apiKey: unwrapProviderCredentialCrypto(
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

export async function deleteOrganizationProviderCredential(input: {
  organizationId: string;
  role: OrganizationMembershipRole;
  provider: LlmProvider;
}) {
  assertProviderCredentialAdmin(input.role);

  return withModelSettings(input.organizationId, async (tx, { preferences }) => {
    if (chosenModels(preferences).some((m) => m.source === "byok" && m.provider === input.provider))
      throw new Error("provider_in_use");
    const deleted = await tx
      .delete(schema.organizationLlmProviderCredentials)
      .where(
        and(
          eq(schema.organizationLlmProviderCredentials.organizationId, input.organizationId),
          eq(schema.organizationLlmProviderCredentials.provider, input.provider),
        ),
      )
      .returning({ id: schema.organizationLlmProviderCredentials.id });

    return deleted.length > 0;
  });
}

export async function getOrganizationProviderCredentialBySlugAndUser(input: {
  organizationSlug: string;
  localUserId: string;
}) {
  const [credential] = await db
    .select({
      provider: schema.organizationLlmProviderCredentials.provider,
      defaultModel: schema.organizationLlmProviderCredentials.defaultModel,
      maskedApiKeySuffix: schema.organizationLlmProviderCredentials.maskedApiKeySuffix,
      lastValidatedAt: schema.organizationLlmProviderCredentials.lastValidatedAt,
      createdAt: schema.organizationLlmProviderCredentials.createdAt,
      updatedAt: schema.organizationLlmProviderCredentials.updatedAt,
      organizationId: schema.organizationLlmProviderCredentials.organizationId,
      membershipRole: schema.organizationMemberships.role,
    })
    .from(schema.organizationLlmProviderCredentials)
    .innerJoin(
      schema.organizations,
      eq(schema.organizationLlmProviderCredentials.organizationId, schema.organizations.id),
    )
    .innerJoin(
      schema.organizationMemberships,
      and(
        eq(schema.organizationMemberships.organizationId, schema.organizations.id),
        eq(schema.organizationMemberships.userId, input.localUserId),
      ),
    )
    .where(eq(schema.organizations.slug, input.organizationSlug))
    .limit(1);

  return credential ?? null;
}
