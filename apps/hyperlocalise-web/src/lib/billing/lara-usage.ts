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
import { timestampFromDate } from "@bufbuild/protobuf/wkt";

import type { DatabaseClient } from "@/lib/database/client";
import { ok, type Result } from "@/lib/primitives/result/results";
import { countRunes } from "@/lib/qa/count-runes";

import { CredentialSource } from "./gen/billing/v1/meter_pb";
import { recordUsage, type InvalidUsageRecordError } from "./meter";

/**
 * Source characters Lara translated, by target locale: what Lara charges us in, and what we bill.
 *
 * Count a string once for each language whose Lara translation was kept. Leave out memory matches,
 * failed strings and repeated requests, which are free.
 */
export type LaraCharacters = Record<string, number>;

/**
 * Adds one string to the count. Pass the text exactly as it was sent to Lara: spaces, tags and
 * placeholders count, and the translation never does.
 */
export function addLaraCharacters(
  total: LaraCharacters,
  targetLocale: string,
  sourceText: string,
): LaraCharacters {
  return mergeLaraCharacters(total, { [targetLocale]: countRunes(sourceText) });
}

export function mergeLaraCharacters(left: LaraCharacters, right: LaraCharacters): LaraCharacters {
  const merged = { ...left };
  for (const [locale, characters] of Object.entries(right)) {
    merged[locale] = (merged[locale] ?? 0) + characters;
  }
  return merged;
}

/** Names Lara in reports, in the `provider/model` form of our other models. */
const LARA_MODEL_ID = "lara/lara";

export type LaraUsage = {
  organizationId: string;
  /**
   * Identifies the work, and is the same on every attempt at it: `job:<id>:run:<workflow run id>`
   * for a job, or the ID of the tool call or request. Usage already recorded under it is kept.
   */
  workKey: string;
  characters: LaraCharacters;
  projectId?: string;
  jobId?: string;
  /** The chat or agent run, a UUID. */
  interactionId?: string;
  /** Our user ID, a UUID. */
  actorUserId?: string;
};

/**
 * Records the Lara translations of one piece of work, as one record per target locale. Pass the
 * transaction that saves the work. An invalid record writes nothing.
 *
 * It has no switch, because no older charge covers Lara: without a record the work is free.
 */
export async function recordLaraUsage(
  database: DatabaseClient,
  usage: LaraUsage,
): Promise<Result<void, InvalidUsageRecordError>> {
  const completedAt = timestampFromDate(new Date());
  for (const [locale, characters] of Object.entries(usage.characters)) {
    if (characters === 0) continue;
    const result = await recordUsage(database, {
      operationKey: `${usage.workKey}:lara:${locale}`,
      organizationId: usage.organizationId,
      lineItemId: "mt.lara.characters",
      quantity: String(characters),
      unit: "character",
      modelId: LARA_MODEL_ID,
      credentialSource: CredentialSource.GATEWAY,
      projectId: usage.projectId,
      jobId: usage.jobId,
      interactionId: usage.interactionId,
      actorUserId: usage.actorUserId,
      completedAt,
    });
    // Records differ only in locale and quantity, so what is wrong with one stops the first.
    if (!result.ok) return result;
  }
  return ok(undefined);
}
