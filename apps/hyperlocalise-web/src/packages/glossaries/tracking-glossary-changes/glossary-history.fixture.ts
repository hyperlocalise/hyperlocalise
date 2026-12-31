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
import type { GlossaryHistoryEvent } from "./glossary-changes";

function event(id: string, overrides: Partial<GlossaryHistoryEvent>): GlossaryHistoryEvent {
  return {
    id,
    conceptId: "concept-1",
    termId: null,
    eventType: "updated",
    actorUserId: "user-1",
    actorDisplayName: "Ada Lovelace",
    reason: null,
    changedFields: [],
    changes: [],
    attributes: {},
    primaryTerm: "Agency",
    conceptExists: true,
    occurredAt: "2026-08-19T12:00:00.000Z",
    ...overrides,
  };
}

/** Newest first: a new status, a deleted term, six edits of one definition, and an import. */
export const glossaryHistoryFixture: GlossaryHistoryEvent[] = [
  event("event-status", {
    category: "status",
    termId: "term-1",
    term: "Agence",
    locale: "fr-FR",
    changedFields: ["status"],
    changes: [{ field: "status", before: "draft", after: "preferred" }],
    reason: "Agreed with the legal team",
    restorable: true,
  }),
  event("event-deleted", {
    category: "delete",
    termId: "term-2",
    term: "Bureau",
    locale: "fr-FR",
    eventType: "deleted",
    changedFields: ["term", "locale", "status"],
    changes: [
      { field: "locale", before: "fr-FR", after: null },
      { field: "term", before: "Bureau", after: null },
      { field: "status", before: "draft", after: null },
    ],
    occurredAt: "2026-08-19T09:00:00.000Z",
    restorable: true,
  }),
  ...Array.from({ length: 6 }, (_, index) =>
    event(`event-definition-${index}`, {
      category: "concept",
      actorUserId: "user-2",
      actorDisplayName: "Lena Vogel",
      changedFields: ["definition"],
      changes: [{ field: "definition", before: `Draft ${5 - index}`, after: `Draft ${6 - index}` }],
      occurredAt: "2026-08-18T09:00:00.000Z",
      restorable: true,
      // The newest edit is the definition now.
      versionRestorable: index > 0,
    }),
  ),
  event("event-import", {
    category: "import",
    conceptId: null,
    eventType: "imported",
    attributes: { runId: "run-1", filename: "terms.csv", created: 12, updated: 3 },
    occurredAt: "2026-08-17T09:00:00.000Z",
  }),
];
