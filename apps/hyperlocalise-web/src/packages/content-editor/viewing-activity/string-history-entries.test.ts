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
import { describe, expect, it } from "vite-plus/test";

import type { ActivityLogItem } from "@/packages/workspace/following-activity/activity-log-list";

import type { SavedVersion } from "./saved-version";
import { readStringHistory, type StringHistoryEntry } from "./string-history-entries";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 8, 10, minute)).toISOString();

function version(
  id: string,
  minute: number,
  text: string,
  rest: Partial<SavedVersion> = {},
): SavedVersion {
  return {
    id,
    text,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt: at(minute),
    actor: { kind: "user", displayName: "Linh", userId: "linh" },
    ...rest,
  };
}

function event(
  id: string,
  minute: number,
  eventType: ActivityLogItem["eventType"],
  payload: Record<string, unknown> = {},
  userId = "linh",
): ActivityLogItem {
  return {
    id,
    eventType,
    createdAt: at(minute),
    payload,
    actor: { credentialId: null, displayName: userId, kind: "user", userId },
    target: { displayName: "en.json", href: null, kind: "string_segment" },
  };
}

function read(
  versions: SavedVersion[] | null,
  events: ActivityLogItem[] | null = null,
  hasMore: { versions?: boolean; events?: boolean } = {},
) {
  return readStringHistory({
    versions: versions && { items: versions, hasMore: hasMore.versions ?? false },
    events: events && { items: events, hasMore: hasMore.events ?? false },
  });
}

const ids = (entries: StringHistoryEntry[]) => entries.map((entry) => entry.id);
const textEntry = (entry: StringHistoryEntry | undefined) => {
  if (entry?.type !== "text") throw new Error("Expected a text entry");
  return entry;
};

describe("readStringHistory", () => {
  it("makes one row of a version and the event about it", () => {
    const { entries } = read(
      [version("v2", 30, "Zwei"), version("v1", 0, "Eins")],
      [
        event("c", 40, "string_segment_commented", {}, "kenji"),
        event("e2", 30, "string_segment_translation_updated", { revisionId: "v2" }),
        event("e1", 0, "string_segment_translation_updated", { revisionId: "v1" }),
      ],
    );

    expect(ids(entries)).toEqual(["c", "v2", "v1"]);
    expect(textEntry(entries[1]).saves[0].before).toBe("Eins");
    expect(textEntry(entries[2]).cause).toBe("added");
  });

  it("matches what a job wrote by the job", () => {
    const { entries } = read(
      [version("v1", 0, "Eins", { provenance: "translation_job", sourceJobId: "job" })],
      [event("e", 0, "string_segment_translation_updated", { jobId: "job" })],
    );

    expect(ids(entries)).toEqual(["v1"]);
    expect(textEntry(entries[0]).cause).toBe("translated");
  });

  it("tells an approval from an approval that also changed the text", () => {
    const { entries } = read(
      [
        version("v3", 40, "Zwei", { status: "approved" }),
        version("v2", 20, "Zwei"),
        version("v1", 0, "Eins", { status: "approved" }),
      ],
      [event("a2", 40, "string_segment_approved"), event("a1", 0, "string_segment_approved")],
    );

    expect(entries.map(({ id, type, kind }) => [id, type, kind])).toEqual([
      ["v3", "status", "approval"],
      ["v2", "text", "edit"],
      ["v1", "text", "approval"],
    ]);
  });

  it("joins one person's saves within five minutes, and keeps each of them", () => {
    const { entries } = read([
      version("v5", 30, "Fünf"),
      version("v4", 12, "Vier", { actor: { kind: "user", displayName: "Kenji", userId: "k" } }),
      version("v3", 11, "Drei"),
      version("v2", 7, "Zwei"),
      version("v1", 0, "Eins"),
    ]);

    expect(ids(entries)).toEqual(["v5", "v4", "v3", "v1"]);
    const joined = textEntry(entries[2]);
    expect(joined.saves.map(({ version: { id } }) => id)).toEqual(["v3", "v2"]);
    expect(joined.saves.at(-1)!.before).toBe("Eins");
  });

  it("does not join saves around something else that happened", () => {
    const { entries } = read(
      [version("v2", 2, "Zwei"), version("v1", 0, "Eins")],
      [event("c", 1, "string_segment_commented", {}, "kenji")],
    );

    expect(ids(entries)).toEqual(["v2", "c", "v1"]);
  });

  it("marks edits since the last approval", () => {
    const { entries } = read([
      version("v3", 40, "Drei"),
      version("v2", 20, "Zwei", { status: "approved" }),
      version("v1", 0, "Eins"),
    ]);

    expect(textEntry(entries[0]).editedAfterApproval).toBe(true);
    expect(textEntry(entries[2]).editedAfterApproval).toBe(false);
  });

  it("knows what a restore put back, and what undoing it puts back", () => {
    const [restored] = read([
      version("v3", 40, "Eins", { restoredFromRevisionId: "v1", isCurrent: true }),
      version("v2", 20, "Zwei"),
      version("v1", 0, "Eins"),
    ]).entries;

    const entry = textEntry(restored);
    expect(entry.cause).toBe("restored");
    expect(entry.restoredFrom?.id).toBe("v1");
    expect(entry.beforeRestore?.id).toBe("v2");
  });

  it("says when the text of an old edit was not kept", () => {
    const events = [event("e", 0, "string_segment_translation_updated")];

    expect(read([], events).entries[0]).toMatchObject({ type: "event", textNotKept: true });
    expect(read(null, events).entries[0]).toMatchObject({ type: "event", textNotKept: false });
  });

  it("holds back rows until everything around them is loaded", () => {
    const versions = [version("v3", 40, "Drei"), version("v2", 20, "Zwei")];
    const events = [
      event("c", 30, "string_segment_commented"),
      event("l", 10, "string_segment_locked"),
    ];

    const waiting = read(versions, events, { versions: true });
    expect(ids(waiting.entries)).toEqual(["v3", "c"]);
    expect(waiting.older).toEqual({ versions: true, events: false });

    const both = read(versions, events, { versions: true, events: true });
    expect(both.older).toEqual({ versions: true, events: false });

    const loaded = read([...versions, version("v1", 0, "Eins")], events);
    expect(ids(loaded.entries)).toEqual(["v3", "c", "v2", "l", "v1"]);
    expect(loaded.older).toEqual({ versions: false, events: false });
  });

  it("doesn't call the oldest version added when the plan hides older ones", () => {
    const versions = { items: [version("v2", 30, "Zwei")], hasMore: false };
    const causeOf = (olderHidden: boolean) =>
      textEntry(
        readStringHistory({ versions: { ...versions, olderHidden }, events: null }).entries[0],
      ).cause;

    expect(causeOf(false)).toBe("added");
    expect(causeOf(true)).not.toBe("added");
  });
});
