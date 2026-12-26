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
import { err, ok, type Result } from "@/lib/primitives/result/results";
import {
  initialPreferences,
  isSameLocale,
  MAX_LANGUAGE_MODELS,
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
  update: ModelPreferenceUpdate,
): Promise<
  Result<ModelPreferences, { code: "provider_credential_not_found" | "too_many_language_models" }>
> {
  const { choice } = update;
  return withModelSettings(organizationId, async (tx, current) => {
    if (
      choice?.source === "byok" &&
      ![...current.connections, ...current.engineConnections].some(
        (c) => c.provider === choice.provider,
      )
    )
      return err({ code: "provider_credential_not_found" });
    const preferences = applyUpdate(current.preferences, update);
    if (Object.keys(preferences.translationByLocale).length > MAX_LANGUAGE_MODELS)
      return err({ code: "too_many_language_models" });
    await tx
      .update(settings)
      .set({ preferences })
      .where(eq(settings.organizationId, organizationId));
    return ok(preferences);
  });
}

function applyUpdate(
  preferences: ModelPreferences,
  update: ModelPreferenceUpdate,
): ModelPreferences {
  if (update.capability !== "translationByLocale")
    return { ...preferences, [update.capability]: update.choice };
  const { locale, choice } = update;
  const models = Object.entries(preferences.translationByLocale);
  const saved = models.some(([key]) => isSameLocale(key, locale));
  return {
    ...preferences,
    translationByLocale: Object.fromEntries([
      ...models.flatMap(([key, model]) =>
        isSameLocale(key, locale)
          ? choice
            ? [[key, choice] as const]
            : []
          : [[key, model] as const],
      ),
      ...(choice && !saved ? [[locale, choice] as const] : []),
    ]),
  };
}
