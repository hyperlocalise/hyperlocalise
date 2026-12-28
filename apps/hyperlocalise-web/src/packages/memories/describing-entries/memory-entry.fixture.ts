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
import type { MemoryEntry } from "./memory-entry";

export const memoryEntryFixture: MemoryEntry = {
  id: "checkout",
  sourceLocale: "en-US",
  targetLocale: "fr-FR",
  sourceText: "Pay {amount} now",
  targetText: "Payer {amount} maintenant",
  provenance: "manual",
  reviewStatus: "approved",
  version: 3,
  updatedAt: "2026-06-05T09:30:00.000Z",
  createdByUserId: "ada",
  importBatchId: null,
  suggestedCount: 12,
};

export const memoryEntriesFixture: MemoryEntry[] = [
  memoryEntryFixture,
  {
    ...memoryEntryFixture,
    id: "basket",
    sourceText: "Your basket is empty",
    targetText: "Votre panier est vide",
    provenance: "import",
    reviewStatus: "pending",
    suggestedCount: 0,
  },
  {
    ...memoryEntryFixture,
    id: "brand",
    sourceText: "Hyperlocalise",
    targetText: "Hyperlocalise",
    provenance: "file_job",
    reviewStatus: "rejected",
    suggestedCount: 3,
  },
  {
    ...memoryEntryFixture,
    id: "account",
    sourceText: "Delete account",
    targetText: "Supprimer le compte",
    provenance: "sync",
    suggestedCount: 41,
  },
];
