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
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import type { NormalizedTranslationMemoryMatch } from "@/lib/providers/contracts/translation-memory-match";

export type ProviderMemorySearchInput = {
  organizationId: string;
  credential: { id: string; providerKind: ExternalTmsProviderKind };
  actorUserId?: string | null;
  externalProjectId: string;
  memory: { id: string; name: string; externalMemoryId: string | null };
  sourceLocale: string;
  targetLocale: string;
  sourceText: string;
  limit: number;
  /** Phrase searches the memories of a job, so it finds nothing without one. */
  externalJobUid?: string | null;
  providerMetadata?: Record<string, unknown>;
};

export type TranslationMemoryMatchResolution = {
  searchProviderMemory: (
    input: ProviderMemorySearchInput,
  ) => Promise<NormalizedTranslationMemoryMatch[]>;
  memorySupportsLiveSearch: (memory: {
    capabilityMode: string | null;
    externalProviderKind: string | null;
  }) => boolean;
};
