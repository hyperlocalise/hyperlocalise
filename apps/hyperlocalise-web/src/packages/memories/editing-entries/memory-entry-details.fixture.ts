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
import { memoryEntryFixture } from "@/packages/memories/describing-entries/memory-entry.fixture";

import type { MemoryEntryActor, MemoryEntryDetails } from "./memory-entry-details";

const nobody: MemoryEntryActor = { userId: null, displayName: null, at: null };
const texts = {
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  sourceText: "Pay {amount} now",
};

export const memoryEntryDetailsFixture: MemoryEntryDetails = {
  memoryEntry: {
    ...memoryEntryFixture,
    metadata: { context: "Button on the checkout page", segmentKey: "checkout.pay", team: "Web" },
    createdAt: "2025-08-01T00:00:00.000Z",
    lastSuggestedAt: "2026-12-20T09:00:00.000Z",
  },
  provenance: {
    origin: "manual",
    provider: null,
    importBatchId: null,
    context: "Button on the checkout page",
    created: { userId: "ada", displayName: "Ada Lovelace", at: "2025-08-01T00:00:00.000Z" },
    modified: { userId: "ada", displayName: "Ada Lovelace", at: "2026-02-03T00:00:00.000Z" },
    reviewed: nobody,
    imported: nobody,
    providerSupplied: nobody,
  },
  variants: [
    { id: "es", targetLocale: "es-ES", targetText: "Pagar {amount} ahora", context: null },
  ],
  auditEvents: [
    {
      id: "created",
      eventType: "created",
      actorKind: "user",
      actorDisplayName: "Ada Lovelace",
      version: 1,
      changedFields: [],
      attributes: {},
      occurredAt: "2025-08-01T00:00:00.000Z",
      after: { ...texts, targetText: "Régler {amount} maintenant" },
      restorable: true,
    },
    {
      id: "updated",
      eventType: "updated",
      actorKind: "user",
      actorDisplayName: "Ada Lovelace",
      version: 2,
      changedFields: ["targetText"],
      attributes: {},
      occurredAt: "2026-02-03T00:00:00.000Z",
      before: { ...texts, targetText: "Régler {amount} maintenant" },
      after: { ...texts, targetText: "Payer {amount} maintenant" },
    },
  ],
  capabilities: { canEdit: true },
  usage: { countedSince: "2026-01-05T00:00:00.000Z", unusedKnownFrom: null },
};
