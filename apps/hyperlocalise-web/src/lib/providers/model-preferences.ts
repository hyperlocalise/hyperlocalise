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
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/database/client";
import {
  initialPreferences,
  readPreferences,
  validChoiceOr,
  type ModelPreferences,
  type ModelPreferenceUpdate,
} from "./shared/model-preferences";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];
const {
  organizationModelPreferences: settings,
  organizationLlmProviderCredentials: keys,
  organizationMachineTranslationCredentials: engineKeys,
} = schema;

export async function storedPreferences(organizationId: string, client: Tx | typeof db = db) {
  const [row] = await client
    .select({ preferences: settings.preferences })
    .from(settings)
    .where(eq(settings.organizationId, organizationId))
    .limit(1);
  return row ? readPreferences(row.preferences) : null;
}

export async function modelSettings(organizationId: string, client: Tx | typeof db = db) {
  const connections = await client
    .select({
      provider: keys.provider,
      defaultModel: keys.defaultModel,
      maskedApiKeySuffix: keys.maskedApiKeySuffix,
      lastValidatedAt: keys.lastValidatedAt,
    })
    .from(keys)
    .where(eq(keys.organizationId, organizationId))
    .orderBy(desc(keys.updatedAt));
  const engineConnections = await client
    .select({
      provider: engineKeys.provider,
      maskedApiKeySuffix: engineKeys.maskedApiKeySuffix,
      lastValidatedAt: engineKeys.lastValidatedAt,
    })
    .from(engineKeys)
    .where(eq(engineKeys.organizationId, organizationId))
    .orderBy(engineKeys.provider);
  const latest = connections[0];
  // Workspaces created before explicit preferences retain their previous choice.
  const preferences =
    (await storedPreferences(organizationId, client)) ??
    initialPreferences(
      latest
        ? validChoiceOr({ source: "byok", provider: latest.provider, id: latest.defaultModel })
        : undefined,
    );
  return { connections, engineConnections, preferences };
}

// Serialize preference writes with key changes, including a workspace's first connection.
export async function withModelSettings<T>(
  organizationId: string,
  write: (tx: Tx, settings: Awaited<ReturnType<typeof modelSettings>>) => Promise<T>,
) {
  return db.transaction(async (tx) => {
    await tx
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(eq(schema.organizations.id, organizationId))
      .for("update");
    const current = await modelSettings(organizationId, tx);
    await tx
      .insert(settings)
      .values({ organizationId, preferences: current.preferences })
      .onConflictDoNothing();
    return write(tx, current);
  });
}

export async function setModelPreference(
  organizationId: string,
  { capability, choice }: ModelPreferenceUpdate,
) {
  return withModelSettings(organizationId, async (tx, current) => {
    if (
      choice.source === "byok" &&
      ![...current.connections, ...current.engineConnections].some(
        (c) => c.provider === choice.provider,
      )
    )
      return null;
    const preferences: ModelPreferences = { ...current.preferences, [capability]: choice };
    await tx
      .update(settings)
      .set({ preferences })
      .where(eq(settings.organizationId, organizationId));
    return preferences;
  });
}
