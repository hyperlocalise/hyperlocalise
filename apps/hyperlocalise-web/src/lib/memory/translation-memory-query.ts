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
import type { MemoryRecord } from "@/api/routes/memory/memory.schema";
import { readApiError } from "@/lib/api-error";
import { apiClient } from "@/lib/api-client-instance";
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { parseLiveProviderMemoryId } from "@/lib/providers/jobs/tms-provider-resource-id";

export function translationMemoryQueryKey(organizationSlug: string, memoryId: string) {
  return ["translation-memory", organizationSlug, memoryId] as const;
}

/**
 * Loads one translation memory. Every query under translationMemoryQueryKey must
 * use this, so they share one shape: go-svc counts segments and locales for
 * workspace memories, and only live provider memories go through Hono.
 */
export async function fetchTranslationMemory(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  fallbackMessage: string;
  signal?: AbortSignal;
}): Promise<MemoryRecord> {
  const { client, organizationSlug, memoryId, fallbackMessage, signal } = input;
  if (parseLiveProviderMemoryId(memoryId)) {
    const response = await apiClient.api.orgs[":organizationSlug"]["translation-memories"][
      ":memoryId"
    ].$get({ param: { organizationSlug, memoryId } }, { init: { signal } });
    if (!response.ok) {
      throw new Error(await readApiError(response, fallbackMessage));
    }
    const body = await response.json();
    return body.memory as MemoryRecord;
  }
  try {
    const body = await client.memory.get(organizationSlug, memoryId, { signal });
    return body.memory as MemoryRecord;
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, fallbackMessage), { cause: error });
  }
}
