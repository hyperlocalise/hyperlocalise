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

import { sessionActivityActor } from "@/lib/activity-log/file-segment-events";
import {
  enqueueIntegrationConnectedActivity,
  enqueueIntegrationDisconnectedActivity,
} from "@/lib/activity-log/integration-events";
import { db, schema } from "@/lib/database/client";
import { err, ok, type Result } from "@/lib/primitives/result/results";
import { MachineTranslationError } from "@/lib/providers/machine-translation/machine-translation-error";
import { OwnKeyEngineClient } from "@/lib/providers/machine-translation/own-key-engine-client";
import { withModelSettings } from "@/lib/providers/model-preferences";
import {
  chosenModels,
  type OwnKeyMachineTranslationProvider,
} from "@/lib/providers/shared/model-preferences";
import {
  decryptProviderCredential,
  encryptProviderCredential,
  maskProviderCredentialSuffix,
  unwrapProviderCredentialCrypto,
} from "@/lib/security/provider-credential-crypto";

const keys = schema.organizationMachineTranslationCredentials;

function ownKey(organizationId: string, provider: OwnKeyMachineTranslationProvider) {
  return and(eq(keys.organizationId, organizationId), eq(keys.provider, provider));
}

/** The workspace's key for an engine, or null when it has none. */
export async function loadMachineTranslationKey(
  organizationId: string,
  provider: OwnKeyMachineTranslationProvider,
): Promise<string | null> {
  const [credential] = await db
    .select()
    .from(keys)
    .where(ownKey(organizationId, provider))
    .orderBy(desc(keys.updatedAt))
    .limit(1);
  if (!credential) return null;
  return unwrapProviderCredentialCrypto(
    decryptProviderCredential({
      algorithm: credential.encryptionAlgorithm,
      keyVersion: credential.keyVersion,
      ciphertext: credential.ciphertext,
      iv: credential.iv,
      authTag: credential.authTag,
    }),
  );
}

/** Checks a key with the engine and saves it, in place of the one before. */
export async function connectMachineTranslationKey(input: {
  organizationId: string;
  userId: string;
  provider: OwnKeyMachineTranslationProvider;
  apiKey: string;
}): Promise<Result<void, { code: "key_refused" | "engine_unreachable" }>> {
  const { organizationId, userId, provider, apiKey } = input;
  try {
    await new OwnKeyEngineClient({ provider, apiKey }).checkKey();
  } catch (error) {
    if (!(error instanceof MachineTranslationError)) throw error;
    return err({ code: error.code === "mt_auth_failed" ? "key_refused" : "engine_unreachable" });
  }

  const encrypted = unwrapProviderCredentialCrypto(encryptProviderCredential(apiKey));
  const now = new Date();
  const values = {
    updatedByUserId: userId,
    maskedApiKeySuffix: maskProviderCredentialSuffix(apiKey),
    encryptionAlgorithm: encrypted.algorithm,
    ciphertext: encrypted.ciphertext,
    iv: encrypted.iv,
    authTag: encrypted.authTag,
    keyVersion: encrypted.keyVersion,
    lastValidatedAt: now,
    updatedAt: now,
  };
  const isNew = await withModelSettings(organizationId, async (tx, settings) => {
    await tx
      .insert(keys)
      .values({ ...values, organizationId, provider, createdByUserId: userId })
      .onConflictDoUpdate({ target: [keys.organizationId, keys.provider], set: values });
    return !settings.engineConnections.some((connection) => connection.provider === provider);
  });
  if (isNew) {
    await enqueueIntegrationConnectedActivity({
      ...sessionActivityActor(userId),
      connectionId: `${organizationId}:${provider}`,
      integrationKind: provider,
      organizationId,
    });
  }
  return ok(undefined);
}

/** Deletes a key, unless translation, of all languages or of one, is set to its engine. */
export async function disconnectMachineTranslationKey(input: {
  organizationId: string;
  userId: string;
  provider: OwnKeyMachineTranslationProvider;
}): Promise<Result<void, { code: "provider_in_use" | "provider_credential_not_found" }>> {
  const { organizationId, userId, provider } = input;
  const result = await withModelSettings(
    organizationId,
    async (
      tx,
      { preferences },
    ): Promise<Awaited<ReturnType<typeof disconnectMachineTranslationKey>>> => {
      if (chosenModels(preferences).some((model) => model.provider === provider))
        return err({ code: "provider_in_use" });
      const deleted = await tx
        .delete(keys)
        .where(ownKey(organizationId, provider))
        .returning({ id: keys.id });
      return deleted.length > 0 ? ok(undefined) : err({ code: "provider_credential_not_found" });
    },
  );
  if (result.ok) {
    await enqueueIntegrationDisconnectedActivity({
      ...sessionActivityActor(userId),
      connectionId: `${organizationId}:${provider}`,
      integrationKind: provider,
      organizationId,
    });
  }
  return result;
}
