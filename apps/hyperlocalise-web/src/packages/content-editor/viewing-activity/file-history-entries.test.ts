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

import { readFileHistory, type FileHistoryItem } from "./file-history-entries";

const START = Date.parse("2026-12-08T10:00:00Z");
let next = 0;

/** Each entry is a second older than the one before, unless `secondsAgo` says otherwise. */
function item(
  eventType: FileHistoryItem["eventType"],
  payload: Record<string, unknown> = {},
  rest: Partial<FileHistoryItem> & { secondsAgo?: number; userId?: string } = {},
): FileHistoryItem {
  next += 1;
  const { secondsAgo = next, userId = "linh", ...fields } = rest;
  return {
    id: `entry-${next}`,
    eventType,
    createdAt: new Date(START - secondsAgo * 1000).toISOString(),
    payload: { segmentId: `string-${next}`, targetLocale: "de-DE", ...payload },
    actor: { credentialId: null, displayName: userId, kind: "user", userId },
    target: { displayName: null, href: null, kind: "string_segment" },
    ...fields,
  };
}

function read(items: FileHistoryItem[], hasMore = false) {
  return readFileHistory({ items, hasMore }).map((entry) =>
    entry.type === "file"
      ? "file"
      : `${entry.kind} ${entry.stringCount}${entry.mayHaveMore ? "+" : ""}`,
  );
}

describe("readFileHistory", () => {
  it("makes one row of a save that also approves", () => {
    const save = { segmentId: "a", nextStatus: "approved" };
    expect(
      read([
        item("string_segment_approved", { segmentId: "a" }),
        item("string_segment_translation_updated", save),
      ]),
    ).toEqual(["approval 1"]);
  });

  it("keeps an approval of another string, language or person", () => {
    const approvals = [
      item("string_segment_approved", { segmentId: "b" }),
      item("string_segment_approved", { segmentId: "a", targetLocale: "fr-FR" }),
      item("string_segment_approved", { segmentId: "a" }, { userId: "kenji" }),
      item("string_segment_translation_updated", { segmentId: "a", nextStatus: "approved" }),
    ];
    expect(read(approvals)).toHaveLength(4);
  });

  it("puts what a job translated in one row, also in several languages", () => {
    const job = { jobId: "job-1", nextStatus: "needs_review" };
    expect(
      read([
        item("string_segment_translation_updated", job),
        item("string_segment_commented"),
        item("string_segment_translation_updated", { ...job, targetLocale: "ja-JP" }),
        item("string_segment_translation_updated", { jobId: "job-2" }),
      ]),
    ).toEqual(["edit 2", "comment 1", "edit 1"]);
  });

  it("says when more strings of a job may be on the next page", () => {
    const job = { jobId: "job-1" };
    const items = [
      item("string_segment_translation_updated", { jobId: "job-2" }),
      item("string_segment_translation_updated", job),
      item("string_segment_translation_updated", job),
    ];
    expect(read(items, true)).toEqual(["edit 1", "edit 2+"]);
    expect(read(items)).toEqual(["edit 1", "edit 2"]);
  });

  it("takes the number of strings that one change says it has", () => {
    const change = { operationId: "replace-1", operationMemberCount: 12 };
    expect(
      read(
        [
          item("string_segment_translation_updated", change),
          item("string_segment_translation_updated", change),
        ],
        true,
      ),
    ).toEqual(["edit 12"]);
  });

  it("joins approvals that one person gives in a row, but no edits", () => {
    expect(
      read([
        item("string_segment_approved"),
        item("string_segment_approved"),
        item("string_segment_approved", {}, { secondsAgo: 3600 }),
        item("string_segment_translation_updated", {}, { secondsAgo: 3601 }),
        item("string_segment_translation_updated", {}, { secondsAgo: 3602 }),
      ]),
    ).toEqual(["approval 2", "approval 1", "edit 1", "edit 1"]);
  });

  it("counts the strings of a lock on several", () => {
    expect(read([item("string_segment_locked", { itemCount: 5 })])).toEqual(["lock 5"]);
  });

  it("keeps uploads apart", () => {
    expect(read([item("file_uploaded"), item("file_translations_imported")])).toEqual([
      "file",
      "file",
    ]);
  });
});
