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
import type { FileOrigin } from "@/packages/projects/tracking-syncs/content-source";
import type { ActivityLogItem } from "@/packages/workspace/following-activity/activity-log-list";

import { classifySegmentActivity, type SegmentActivityKind } from "./activity-kinds";
import { SAVES_TOGETHER_MS, SAME_ACTION_MS } from "./string-history-entries";

/** The version of the source file that an upload or a sync brought in. */
export type FileHistoryVersion = {
  storedFileId: string;
  /** Null when we don't know what brought it in. */
  origin: FileOrigin | null;
  commitSha: string | null;
  /** `skipped` when a newer version came before this one was read. */
  ingestState: "pending" | "ingesting" | "ingested" | "failed" | "skipped";
  /** The file's strings come from this version. */
  isCurrent: boolean;
  /** Null for a version that was not read yet, or is from before we counted. */
  changes: { added: number; changed: number; removed: number } | null;
};

/** An entry of the activity log, with what the server knows about it. */
export type FileHistoryItem = ActivityLogItem & {
  fileVersion?: FileHistoryVersion;
  string?: { key: string; sourceText: string };
  /** What a save wrote. `before` is null for a first translation. */
  textChange?: { before: string | null; after: string };
};

export type FileHistoryStringsEntry = {
  type: "strings";
  id: string;
  at: string;
  kind: SegmentActivityKind;
  /** Newest first. Several when one action, or one person in one go, did the same to them. */
  items: [FileHistoryItem, ...FileHistoryItem[]];
  stringCount: number;
  /** Older strings of the same action may be on a page that is not loaded. */
  mayHaveMore: boolean;
};

/** One row of a file's history. */
export type FileHistoryEntry =
  | { type: "file"; id: string; at: string; item: FileHistoryItem }
  | FileHistoryStringsEntry;

function payloadText(item: ActivityLogItem, key: string): string {
  const value = item.payload[key];
  return typeof value === "string" ? value : "";
}

function payloadCount(item: ActivityLogItem, key: string): number | undefined {
  const value = item.payload[key];
  return typeof value === "number" ? value : undefined;
}

export function fileHistoryItemText(
  item: ActivityLogItem,
  key: "targetLocale" | "sourcePath" | "jobId" | "projectId" | "fileName" | "nextStatus",
): string | null {
  return payloadText(item, key) || null;
}

/** Whether a save wrote another text. True when we don't know. */
export function changedTheText(item: FileHistoryItem): boolean {
  return !item.textChange || item.textChange.before !== item.textChange.after;
}

function sameString(item: ActivityLogItem): string {
  return [
    payloadText(item, "segmentId"),
    payloadText(item, "targetLocale"),
    item.actor.kind,
    item.actor.userId,
  ].join("\n");
}

/** Saving and approving at once writes two entries. The save says both. */
function withoutRepeatedApprovals(items: readonly FileHistoryItem[]): FileHistoryItem[] {
  const approvingSaves = new Map<string, number[]>();
  for (const item of items) {
    if (
      item.eventType === "string_segment_translation_updated" &&
      classifySegmentActivity(item) === "approval"
    ) {
      const key = sameString(item);
      approvingSaves.set(key, [...(approvingSaves.get(key) ?? []), Date.parse(item.createdAt)]);
    }
  }
  return items.filter(
    (item) =>
      item.eventType !== "string_segment_approved" ||
      !approvingSaves
        .get(sameString(item))
        ?.some((at) => Math.abs(at - Date.parse(item.createdAt)) <= SAME_ACTION_MS),
  );
}

/** The job, or the change to several strings at once, that an entry is a part of. */
function actionOf(item: FileHistoryItem): string | null {
  const jobId = payloadText(item, "jobId");
  if (jobId && item.eventType === "string_segment_translation_updated") return `job:${jobId}`;
  const operationId = payloadText(item, "operationId");
  return operationId ? `operation:${operationId}` : null;
}

/** What people do to many strings in a row, where each one says little by itself. */
const DONE_IN_A_ROW: ReadonlySet<SegmentActivityKind> = new Set(["approval", "lock", "visibility"]);

function continuesRow(entry: FileHistoryStringsEntry, item: FileHistoryItem): boolean {
  const last = entry.items.at(-1)!;
  return (
    DONE_IN_A_ROW.has(entry.kind) &&
    !actionOf(last) &&
    // An approval that also changed the text has something to show.
    !(item.textChange && changedTheText(item)) &&
    !(last.textChange && changedTheText(last)) &&
    classifySegmentActivity(item) === entry.kind &&
    item.eventType === last.eventType &&
    item.actor.kind === last.actor.kind &&
    item.actor.userId === last.actor.userId &&
    payloadText(item, "targetLocale") === payloadText(last, "targetLocale") &&
    payloadText(item, "sourcePath") === payloadText(last, "sourcePath") &&
    Date.parse(last.createdAt) - Date.parse(item.createdAt) <= SAVES_TOGETHER_MS
  );
}

/** How many strings an entry of the log stands for. */
function stringsIn(item: FileHistoryItem): number {
  return payloadCount(item, "itemCount") ?? 1;
}

/** Turns the activity log, newest first, into the rows of a file's history. */
export function readFileHistory({
  items,
  hasMore,
}: {
  items: readonly FileHistoryItem[];
  hasMore: boolean;
}): FileHistoryEntry[] {
  const entries: FileHistoryEntry[] = [];
  const byAction = new Map<string, FileHistoryStringsEntry>();
  for (const item of withoutRepeatedApprovals(items)) {
    const base = { id: item.id, at: item.createdAt };
    if (!item.eventType.startsWith("string_segment_")) {
      entries.push({ ...base, type: "file", item });
      continue;
    }
    const action = actionOf(item);
    const previous = entries.at(-1);
    const row =
      (action ? byAction.get(action) : undefined) ??
      (!action && previous?.type === "strings" && continuesRow(previous, item)
        ? previous
        : undefined);
    if (row) {
      row.items.push(item);
      row.stringCount += stringsIn(item);
      continue;
    }
    const entry: FileHistoryStringsEntry = {
      ...base,
      type: "strings",
      kind: classifySegmentActivity(item),
      items: [item],
      stringCount: stringsIn(item),
      mayHaveMore: false,
    };
    entries.push(entry);
    if (action) byAction.set(action, entry);
  }
  for (const entry of entries) {
    if (entry.type !== "strings") continue;
    // The server counts the strings of one change. Of a job we only know those we have.
    const known = payloadCount(entry.items[0], "operationMemberCount");
    if (known !== undefined) {
      entry.stringCount = Math.max(known, entry.items.length);
    } else {
      entry.mayHaveMore = hasMore && entry.items.includes(items.at(-1)!);
    }
  }
  return entries;
}
