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
import type { GoSvcClient } from "@/lib/go-svc/go-svc-client";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";

/** The id in a memory page's address. A live one, such as `crowdin:tm:42`, arrives encoded. */
export function decodeMemoryRouteId(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function translationMemoryQueryKey(organizationSlug: string, memoryId: string) {
  return ["translation-memory", organizationSlug, memoryId] as const;
}

/**
 * Loads one translation memory. Every query under translationMemoryQueryKey must
 * use this, so they share one shape. go-svc serves workspace memories and live
 * provider ones alike.
 */
export async function fetchTranslationMemory(input: {
  client: GoSvcClient;
  organizationSlug: string;
  memoryId: string;
  fallbackMessage: string;
  signal?: AbortSignal;
}): Promise<MemoryRecord> {
  const { client, organizationSlug, memoryId, fallbackMessage, signal } = input;
  try {
    const body = await client.memory.get(organizationSlug, memoryId, { signal });
    return body.memory as MemoryRecord;
  } catch (error) {
    throw new Error(goSvcErrorMessage(error, fallbackMessage), { cause: error });
  }
}
