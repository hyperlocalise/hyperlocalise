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

import type { ActivityLogItem } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/settings/_components/activity-log-list";

import {
  classifySegmentActivity,
  matchesSegmentActivityFilter,
  segmentActivityRevisionChange,
  summarizeSegmentActivity,
} from "./content-editor-segment-activity-model";

function entry(
  id: string,
  eventType: ActivityLogItem["eventType"],
  createdAt: string,
  payload: Record<string, unknown> = {},
): ActivityLogItem {
  return {
    id,
    eventType,
    createdAt,
    payload,
    actor: { credentialId: null, displayName: "Minh", kind: "user", userId: "user-1" },
    target: { displayName: "en-US.json", href: null, kind: "string_segment" },
  };
}

describe("classifySegmentActivity", () => {
  it("tells approvals, send-backs, QA overrides and edits apart", () => {
    expect(classifySegmentActivity(entry("1", "string_segment_approved", "2026-12-01"))).toBe(
      "approval",
    );
    expect(
      classifySegmentActivity(
        entry("2", "string_segment_status_changed", "2026-12-01", { nextStatus: "needs_review" }),
      ),
    ).toBe("send_back");
    expect(
      classifySegmentActivity(
        entry("3", "string_segment_translation_updated", "2026-12-01", { qaOverridden: true }),
      ),
    ).toBe("qa_override");
    expect(
      classifySegmentActivity(
        entry("4", "string_segment_translation_updated", "2026-12-01", { nextStatus: "reviewed" }),
      ),
    ).toBe("approval");
    expect(
      classifySegmentActivity(
        entry("4b", "string_segment_translation_updated", "2026-12-01", { nextStatus: "approved" }),
      ),
    ).toBe("approval");
    expect(
      classifySegmentActivity(
        entry("4c", "string_segment_status_changed", "2026-12-01", { nextStatus: "approved" }),
      ),
    ).toBe("approval");
    expect(
      classifySegmentActivity(entry("5", "string_segment_translation_updated", "2026-12-01")),
    ).toBe("edit");
    expect(classifySegmentActivity(entry("6", "string_segment_commented", "2026-12-01"))).toBe(
      "comment",
    );
    expect(classifySegmentActivity(entry("7", "string_segment_locked", "2026-12-01"))).toBe("lock");
  });

  it("filters approvals, edits and comments", () => {
    expect(matchesSegmentActivityFilter("send_back", "approvals")).toBe(true);
    expect(matchesSegmentActivityFilter("qa_override", "edits")).toBe(true);
    expect(matchesSegmentActivityFilter("edit", "comments")).toBe(false);
    expect(matchesSegmentActivityFilter("lock", "all")).toBe(true);
  });
});

describe("summarizeSegmentActivity", () => {
  it("reports the latest approval and flags edits made after it", () => {
    const items = [
      entry("edit-late", "string_segment_translation_updated", "2026-12-05T10:00:00Z"),
      entry("approve", "string_segment_approved", "2026-12-04T10:00:00Z"),
      entry("same-save", "string_segment_translation_updated", "2026-12-04T10:00:00Z"),
      entry("edit-early", "string_segment_translation_updated", "2026-12-03T10:00:00Z"),
    ];

    const summary = summarizeSegmentActivity(items);

    expect(summary.status).toEqual({ kind: "approved", item: items[1] });
    expect([...summary.editedAfterApprovalIds]).toEqual(["edit-late"]);
  });

  it("reports a string sent back to review", () => {
    const items = [
      entry("back", "string_segment_status_changed", "2026-12-05", { nextStatus: "needs_review" }),
      entry("approve", "string_segment_approved", "2026-12-04"),
    ];

    expect(summarizeSegmentActivity(items).status?.kind).toBe("needs_review");
    expect(summarizeSegmentActivity(items).editedAfterApprovalIds.size).toBe(0);
  });

  it("falls back to the latest edit when nothing was approved", () => {
    const items = [entry("edit", "string_segment_translation_updated", "2026-12-05")];

    expect(summarizeSegmentActivity(items).status?.kind).toBe("edited");
  });
});

describe("segmentActivityRevisionChange", () => {
  const revisions = [
    { id: "r3", text: "Bonjour le monde" },
    { id: "r2", text: "Bonjour monde" },
    { id: "r1", text: "Salut" },
  ];

  it("pairs the revision an edit wrote with the one before it", () => {
    const item = entry("e", "string_segment_translation_updated", "2026-12-05", {
      revisionId: "r3",
    });

    expect(segmentActivityRevisionChange(item, revisions, false)).toEqual({
      before: "Bonjour monde",
      after: "Bonjour le monde",
    });
  });

  it("gives no change for the oldest loaded revision while older ones are not loaded", () => {
    const item = entry("e", "string_segment_translation_updated", "2026-12-05", {
      revisionId: "r1",
    });

    expect(segmentActivityRevisionChange(item, revisions, false)).toBeNull();
    expect(segmentActivityRevisionChange(item, revisions, true)).toEqual({
      before: "",
      after: "Salut",
    });
  });
});
