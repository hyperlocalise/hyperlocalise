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
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { resolvePhraseTmsProjectUid } from "@/lib/providers/adapters/phrase/phrase-provider";
import { searchTmsMemory } from "@/lib/providers/capabilities/tms-match-search";
import { memorySupportsLiveSearch } from "@/lib/providers/contracts/memory-live-search";
import {
  normalizeProviderTranslationMemoryMatch,
  type NormalizedTranslationMemoryMatch,
} from "@/lib/providers/contracts/translation-memory-match";
import type {
  ProviderMemorySearchInput,
  TranslationMemoryMatchResolution,
} from "@/lib/providers/contracts/translation-memory-matcher";

const logger = createLogger("provider-memory-search");
const MAX_PROVIDER_MEMORY_MATCHES = 50;

/** What one attached memory of a TMS holds for a source text. Empty when the TMS can't say. */
export async function searchProviderMemory(
  input: ProviderMemorySearchInput,
): Promise<NormalizedTranslationMemoryMatch[]> {
  const { providerKind } = input.credential;
  const externalMemoryId = input.memory.externalMemoryId?.trim() || undefined;
  const externalJobId = input.externalJobUid?.trim() || undefined;
  if (
    (!externalMemoryId && providerKind !== "crowdin") ||
    (!externalJobId && providerKind === "phrase")
  ) {
    return [];
  }

  const externalProjectId =
    providerKind === "phrase"
      ? resolvePhraseTmsProjectUid(
          { providerMetadata: input.providerMetadata ?? {} },
          input.externalProjectId,
        )
      : input.externalProjectId.trim();
  if (!externalProjectId) {
    return [];
  }

  const found = await searchTmsMemory({
    organizationId: input.organizationId,
    credential: input.credential,
    actorUserId: input.actorUserId,
    externalProjectId,
    externalMemoryId,
    externalJobId,
    sourceLocale: input.sourceLocale,
    targetLocale: input.targetLocale,
    expressions: [input.sourceText],
    limit: Math.min(input.limit, MAX_PROVIDER_MEMORY_MATCHES),
  });
  if (isErr(found)) {
    logger.warn(
      {
        code: found.error.code,
        organizationId: input.organizationId,
        providerKind,
        memoryId: input.memory.id,
      },
      "live translation memory search failed",
    );
    return [];
  }

  return found.value.map((match, index) =>
    normalizeProviderTranslationMemoryMatch({
      sourceText: match.sourceText,
      targetText: match.targetText,
      sourceLocale: input.sourceLocale,
      targetLocale: input.targetLocale,
      matchScore: match.matchScore,
      providerKind,
      resourceId: input.memory.id,
      externalResourceId: match.externalMemoryId,
      externalSegmentId: match.externalSegmentId,
      memoryName: input.memory.name,
      rank: 1 - index * 0.01,
    }),
  );
}

export const defaultTranslationMemoryMatchResolution: TranslationMemoryMatchResolution = {
  searchProviderMemory,
  memorySupportsLiveSearch,
};
