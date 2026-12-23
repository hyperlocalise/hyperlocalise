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
import type { Memory } from "@/lib/database/types";
import { providerSupportsTranslationMemoryMatch } from "@/lib/providers/adapters/tms-provider-registry";

export const MEMORY_CAPABILITY_ACTIONS = [
  "read",
  "search",
  "edit",
  "review",
  "import",
  "export",
  "bulk_mutation",
  "archive",
  "restore",
  "delete",
] as const;

export type MemoryCapabilityAction = (typeof MEMORY_CAPABILITY_ACTIONS)[number];

export const MEMORY_CAPABILITY_REASONS = [
  "unauthorized",
  "unsupported",
  "read_only",
  "archived",
  "unavailable",
] as const;

export type MemoryCapabilityReason = (typeof MEMORY_CAPABILITY_REASONS)[number];

export type MemoryCapabilityDecision = {
  allowed: boolean;
  reason: MemoryCapabilityReason | null;
};

export type MemoryCapabilities = Record<MemoryCapabilityAction, MemoryCapabilityDecision>;

/**
 * Background writers run without an interactive membership context. They
 * still use the same resource policy: only active native memories are
 * writable by server-side translation jobs.
 */
export function isMemoryWritableForExecution(memory: Pick<Memory, "source" | "status">) {
  return memory.source === "native" && memory.status === "active";
}

/**
 * Background translation jobs may reuse only active memories whose persisted
 * entries are valid search sources for the memory's capability mode.
 */
export function isMemorySearchableForExecution(
  memory: Pick<Memory, "source" | "status" | "capabilityMode" | "externalProviderKind">,
) {
  if (memory.status !== "active") {
    return false;
  }

  if (memory.source === "native") {
    return true;
  }

  return (
    memory.capabilityMode !== "reference_only" &&
    memory.externalProviderKind != null &&
    providerSupportsTranslationMemoryMatch(memory.externalProviderKind)
  );
}
