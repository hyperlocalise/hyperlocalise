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
import type {
  MemoryEntry,
  MemoryEntryReviewStatus,
  MemoryEntryUsage,
} from "@/packages/memories/describing-entries/memory-entry";

/** Who did something to an entry, and when. */
export type MemoryEntryActor = {
  userId: string | null;
  displayName: string | null;
  at: string | null;
};

type MemoryEntryTexts = Pick<
  MemoryEntry,
  "sourceLocale" | "targetLocale" | "sourceText" | "targetText"
>;

/** One change of an entry, which made a version of it. */
export type MemoryEntryEvent = {
  id: string;
  eventType: "created" | "updated" | "reviewed" | "imported" | "synced";
  actorKind: "user" | "import" | "provider" | "system";
  actorDisplayName: string | null;
  version: number;
  changedFields: string[];
  /** Has `restoredFromVersion` when it brought back an earlier version. */
  attributes: Record<string, unknown>;
  occurredAt: string;
  /** The entry's texts around a change of them, where they are known. */
  before?: MemoryEntryTexts | null;
  after?: MemoryEntryTexts | null;
  /** The entry can get the texts of this version back. */
  restorable?: boolean;
};

/** Everything the panel of an entry shows. */
export type MemoryEntryDetails = {
  memoryEntry: MemoryEntry & {
    metadata: Record<string, unknown>;
    createdAt: string;
    lastSuggestedAt?: string;
  };
  provenance: {
    origin: string;
    provider: string | null;
    importBatchId: string | null;
    context: string | null;
    created: MemoryEntryActor;
    modified: MemoryEntryActor;
    reviewed: MemoryEntryActor;
    imported: MemoryEntryActor;
    providerSupplied: MemoryEntryActor;
  };
  /** Other translations of the same source text. */
  variants: { id: string; targetLocale: string; targetText: string; context: string | null }[];
  auditEvents: MemoryEntryEvent[];
  capabilities: {
    canEdit: boolean;
    /** Why nobody can edit it here, whatever their role. */
    readOnlyReason?: "external_tms" | "reference_only" | null;
  };
  /** Left out while nobody counts suggestions. */
  usage?: MemoryEntryUsage;
};

/** What people change in an entry. */
export type MemoryEntryChanges = {
  reviewStatus: MemoryEntryReviewStatus;
  /** Left out for people who can only review. */
  content?: MemoryEntryTexts & { context: string };
};

/** `stale` when someone else saved the entry first. */
export type MemoryEntrySaveResult = "saved" | "stale";

export type NewMemoryEntry = MemoryEntryTexts & {
  /** The key of the string the entry belongs to, or empty. */
  key: string;
  reviewStatus: "approved" | "pending";
};
