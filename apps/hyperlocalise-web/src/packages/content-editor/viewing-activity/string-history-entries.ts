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
import type { ActivityLogItem } from "@/packages/workspace/following-activity/activity-log-list";

import {
  classifySegmentActivity,
  isSegmentActivityEdit,
  segmentActivityRevisionId,
  type SegmentActivityFilter,
  type SegmentActivityKind,
} from "./activity-kinds";
import type { SavedVersion } from "./saved-version";

/** Saves by one person on one string, each this soon after the one before, are one row. */
export const SAVES_TOGETHER_MS = 5 * 60 * 1000;

/** An approval's event is written just after its version, in a request of its own. */
export const SAME_ACTION_MS = 10_000;

const UNDO_OPERATION_PREFIX = "undo:";

/** One saved version and what it changed. */
export type HistorySave = {
  version: SavedVersion;
  /** The text before it. Undefined when that is not known. */
  before: string | undefined;
  /** The string still has this text. */
  isCurrentText: boolean;
};

/** How a text came to be. */
export type HistoryCause = "added" | "edited" | "imported" | "translated" | "restored" | "undone";

type EntryBase = { id: string; at: string; kind: SegmentActivityKind };

/** One row of a string's history. */
export type StringHistoryEntry = EntryBase &
  (
    | {
        type: "text";
        cause: HistoryCause;
        /** Newest first. The row shows the change from before the last to after the first. */
        saves: [HistorySave, ...HistorySave[]];
        /** The version that it put back, when that one is loaded. */
        restoredFrom?: SavedVersion;
        /** For the version a string has now after a restore: the one to go back to. */
        beforeRestore?: SavedVersion;
        /** How many strings the same action changed. Undefined when that is not known. */
        stringCount?: number;
        editedAfterApproval: boolean;
      }
    /** A new status for the same text. */
    | { type: "status"; save: HistorySave; sentBack: boolean }
    /** Anything else that people did, and edits whose text was not kept. */
    | { type: "event"; item: ActivityLogItem; textNotKept: boolean }
  );

/** A list from the server, newest first, that may have older items to load. */
export type HistoryPart<Item> = {
  items: readonly Item[];
  hasMore: boolean;
  /** There are older items, which the plan doesn't show. */
  olderHidden?: boolean;
};

export type StringHistory = {
  entries: StringHistoryEntry[];
  /** Which parts to load for older rows. */
  older: { versions: boolean; events: boolean };
};

const timeOf = (item: { createdAt: string }) => Date.parse(item.createdAt);

/**
 * Up to when a part is complete. What is at that moment itself has to wait: the version before it,
 * or something else from the same moment, may not be loaded.
 */
function completeSince<Item extends { createdAt: string }>(part: HistoryPart<Item> | null) {
  const oldest = part?.items.at(-1);
  if (!part?.hasMore) return Number.NEGATIVE_INFINITY;
  return oldest ? timeOf(oldest) : Number.POSITIVE_INFINITY;
}

function readSaves(versions: readonly SavedVersion[], complete: boolean): HistorySave[] {
  let isCurrentText = true;
  return versions.map((version, index) => {
    if (version.text !== versions[0]?.text) isCurrentText = false;
    const previous = versions[index + 1];
    return {
      version,
      before: previous ? previous.text : complete ? "" : undefined,
      isCurrentText,
    };
  });
}

function causeOf({ version, before }: HistorySave): HistoryCause {
  if (version.restoredFromRevisionId) return "restored";
  if (version.operationId?.startsWith(UNDO_OPERATION_PREFIX)) return "undone";
  if (version.provenance === "import") return "imported";
  if (version.provenance === "translation_job" || version.provenance === "agent") {
    return "translated";
  }
  return before === "" ? "added" : "edited";
}

/** Which event tells of the same save as a version, if any. Each event is used once. */
function takeEventsOf(version: SavedVersion, events: Set<ActivityLogItem>): ActivityLogItem[] {
  const taken = [...events].filter((event) => {
    if (event.eventType === "string_segment_translation_updated") {
      return (
        segmentActivityRevisionId(event) === version.id ||
        (typeof event.payload.jobId === "string" && event.payload.jobId === version.sourceJobId)
      );
    }
    const sameMoment =
      event.actor.userId === version.actor.userId &&
      Math.abs(timeOf(event) - timeOf(version)) <= SAME_ACTION_MS;
    if (event.eventType === "string_segment_approved") {
      return sameMoment && version.status === "approved";
    }
    return (
      event.eventType === "string_segment_status_changed" &&
      sameMoment &&
      event.payload.nextStatus === version.status
    );
  });
  for (const event of taken) events.delete(event);
  return taken;
}

function statusKind(status: string): SegmentActivityKind {
  return status === "approved" ? "approval" : "send_back";
}

function entryOfSave(
  save: HistorySave,
  previous: SavedVersion | undefined,
  events: Set<ActivityLogItem>,
  versions: readonly SavedVersion[],
): StringHistoryEntry {
  const { version, before } = save;
  const own = takeEventsOf(version, events);
  const base = { id: version.id, at: version.createdAt };
  const cause = causeOf(save);
  if (version.text === before && previous && cause !== "restored" && cause !== "undone") {
    return {
      ...base,
      type: "status",
      kind: statusKind(version.status),
      save,
      sentBack: own.some((event) => event.payload.sentBack === true),
    };
  }
  const approved =
    version.status === "approved" &&
    version.actor.kind === "user" &&
    (cause === "edited" || cause === "added");
  const members = own.map((event) => event.payload.operationMemberCount);
  return {
    ...base,
    type: "text",
    kind: approved
      ? "approval"
      : own.some((event) => event.payload.qaOverridden === true)
        ? "qa_override"
        : "edit",
    cause,
    saves: [save],
    restoredFrom: versions.find(({ id }) => id === version.restoredFromRevisionId),
    beforeRestore: cause === "restored" && version.isCurrent ? previous : undefined,
    stringCount: members.find((count) => typeof count === "number"),
    editedAfterApproval: false,
  };
}

/** True when `older` is another save in the run of edits that `newer` ends. */
function belongTogether(newer: StringHistoryEntry, older: StringHistoryEntry) {
  if (newer.type !== "text" || older.type !== "text") return false;
  const last = newer.saves.at(-1)!.version;
  const { version } = older.saves[0];
  return (
    newer.cause === "edited" &&
    (older.cause === "edited" || older.cause === "added") &&
    isSegmentActivityEdit(older.kind) &&
    last.actor.kind === "user" &&
    version.actor.kind === "user" &&
    last.actor.userId !== null &&
    last.actor.userId === version.actor.userId &&
    timeOf(last) - timeOf(version) <= SAVES_TOGETHER_MS
  );
}

function joinSaves(entries: readonly StringHistoryEntry[]): StringHistoryEntry[] {
  const joined: StringHistoryEntry[] = [];
  for (const entry of entries) {
    const newer = joined.at(-1);
    if (newer?.type === "text" && entry.type === "text" && belongTogether(newer, entry)) {
      joined[joined.length - 1] = {
        ...newer,
        kind: newer.kind === "edit" ? entry.kind : newer.kind,
        cause: entry.cause === "added" ? "added" : newer.cause,
        saves: [...newer.saves, ...entry.saves],
      };
    } else {
      joined.push(entry);
    }
  }
  return joined;
}

/** Marks the edits that a reviewer most needs to see: those since the last approval. */
function markEditedAfterApproval(entries: StringHistoryEntry[]): StringHistoryEntry[] {
  const decision = entries.findIndex(({ kind }) => kind === "approval" || kind === "send_back");
  if (decision < 0 || entries[decision]!.kind !== "approval") return entries;
  return entries.map((entry, index) =>
    index < decision && entry.type === "text" ? { ...entry, editedAfterApproval: true } : entry,
  );
}

/**
 * One list out of a string's saved versions and its activity log, newest first. An edit is in both:
 * it becomes one row, with its text from the version. Null stands for a part that this string or
 * person doesn't have. Rows older than what both parts have loaded wait, so none appears later
 * between two that are already on screen.
 */
export function readStringHistory({
  versions,
  events,
}: {
  versions: HistoryPart<SavedVersion> | null;
  events: HistoryPart<ActivityLogItem> | null;
}): StringHistory {
  const since = Math.max(completeSince(versions), completeSince(events));
  const isLoaded = (item: { createdAt: string }) => timeOf(item) > since;

  const saved = versions?.items ?? [];
  const remaining = new Set(events?.items);
  const saves = readSaves(saved, !versions?.hasMore && !versions?.olderHidden);
  const texts = saves.map((save, index) => entryOfSave(save, saved[index + 1], remaining, saved));
  const others = [...remaining].flatMap((item): StringHistoryEntry[] => {
    const isEdit = item.eventType === "string_segment_translation_updated";
    // Its version comes with the older ones.
    if (isEdit && versions?.hasMore) return [];
    return [
      {
        type: "event",
        id: item.id,
        at: item.createdAt,
        kind: classifySegmentActivity(item),
        item,
        textNotKept: isEdit && versions !== null,
      },
    ];
  });

  const entries = [...texts, ...others]
    .filter((entry) => isLoaded({ createdAt: entry.at }))
    .toSorted((a, b) => Date.parse(b.at) - Date.parse(a.at));
  return {
    entries: markEditedAfterApproval(joinSaves(entries)),
    older: {
      versions: Boolean(versions?.hasMore) && completeSince(versions) === since,
      events: Boolean(events?.hasMore) && completeSince(events) === since,
    },
  };
}

/** An approval that also changed the text is under both Edits and Approvals. */
export function matchesStringHistoryFilter(
  entry: StringHistoryEntry,
  filter: SegmentActivityFilter,
): boolean {
  switch (filter) {
    case "all":
      return true;
    case "approvals":
      return entry.kind === "approval" || entry.kind === "send_back";
    case "edits":
      return entry.type === "text" || isSegmentActivityEdit(entry.kind);
    case "comments":
      return entry.kind === "comment";
  }
}
