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
import { createIntl } from "react-intl";
import { describe, expect, it } from "vite-plus/test";

import {
  collapseGlossaryHistoryRuns,
  describeGlossaryEvent,
  glossaryDayLabel,
  glossaryFieldValue,
  glossaryImportRunId,
  groupGlossaryEventsByDay,
  type GlossaryHistoryEvent,
} from "./glossary-changes";

const intl = createIntl({ locale: "en", messages: {}, timeZone: "Pacific/Pago_Pago" });

function event(overrides: Partial<GlossaryHistoryEvent> = {}): GlossaryHistoryEvent {
  return {
    id: "event-1",
    conceptId: "concept-1",
    termId: "term-1",
    eventType: "updated",
    actorUserId: "user-1",
    actorDisplayName: "Ada Lovelace",
    reason: null,
    changedFields: [],
    changes: [],
    attributes: {},
    occurredAt: "2026-09-10T12:00:00.000Z",
    primaryTerm: "Shipping label",
    term: "Versandetikett",
    locale: "de-DE",
    category: "term",
    ...overrides,
  };
}

describe("describeGlossaryEvent", () => {
  it("names both values when only the status changed", () => {
    const summary = describeGlossaryEvent(
      event({
        changedFields: ["status"],
        changes: [{ field: "status", before: "draft", after: "preferred" }],
      }),
      intl,
    );
    expect(summary).toContain("Versandetikett");
    expect(summary).toMatch(/draft/i);
    expect(summary).toMatch(/preferred/i);
  });

  it("tells an approval from a rejection", () => {
    const review = (decision: string) =>
      describeGlossaryEvent(event({ eventType: "reviewed", attributes: { decision } }), intl);
    expect(review("approve")).toMatch(/approved/i);
    expect(review("reject")).toMatch(/rejected/i);
  });

  it("names the file of an import and the projects of an assignment", () => {
    const imported = event({
      eventType: "imported",
      termId: null,
      attributes: { runId: "run-1", filename: "terms.csv", created: 3, updated: 1 },
    });
    expect(describeGlossaryEvent(imported, intl)).toContain("terms.csv");
    expect(glossaryImportRunId(imported)).toBe("run-1");
    expect(glossaryImportRunId(event())).toBeNull();
    expect(
      describeGlossaryEvent(
        event({
          eventType: "projects_changed",
          attributes: { attached: [{ projectId: "p", projectName: "Mobile app" }] },
        }),
        intl,
      ),
    ).toContain("Mobile app");
  });
});

describe("glossaryFieldValue", () => {
  it("reads languages and switches as words", () => {
    expect(glossaryFieldValue("locale", "de-DE", intl)).toContain("German");
    expect(glossaryFieldValue("caseSensitive", true, intl)).toBe("On");
    expect(glossaryFieldValue("note", "", intl)).not.toBe("");
  });

  it("names a glossary's icon and its color", () => {
    const value = (icon: unknown) => glossaryFieldValue("icon", icon, intl);
    expect(value({ type: "icon", name: "book-open", color: "sky" })).toBe("book open (Sky)");
    expect(value({ type: "emoji", emoji: "🚀", color: "mint" })).toBe("🚀 (Mint)");
    expect(value(null)).toBe("Automatic");
  });
});

describe("history grouping", () => {
  it("splits days and names the recent ones", () => {
    // Pago Pago is eleven hours behind UTC, so its September 10 starts at 11:00 UTC.
    const now = new Date("2026-09-11T02:00:00Z");
    const days = groupGlossaryEventsByDay(
      [
        event({ id: "a", occurredAt: "2026-09-11T01:00:00Z" }),
        event({ id: "b", occurredAt: "2026-09-10T11:00:00Z" }),
        event({ id: "c", occurredAt: "2026-09-10T10:59:00Z" }),
      ],
      "Pacific/Pago_Pago",
    );
    expect(days.map((day) => day.events.map(({ id }) => id))).toEqual([["a", "b"], ["c"]]);
    expect(glossaryDayLabel(days[0]!.occurredAt, intl, now)).toBe("Today");
    expect(glossaryDayLabel(days[1]!.occurredAt, intl, now)).toBe("Yesterday");
  });

  it("hides most of a long run by one person and keeps short ones whole", () => {
    const run = (count: number, actorUserId: string) =>
      Array.from({ length: count }, (_, index) =>
        event({ id: `${actorUserId}-${index}`, actorUserId }),
      );
    const runs = collapseGlossaryHistoryRuns([...run(6, "ada"), ...run(4, "grace")], "UTC");
    expect(runs.map(({ shown, hidden }) => [shown.length, hidden.length])).toEqual([
      [2, 4],
      [4, 0],
    ]);
  });
});
