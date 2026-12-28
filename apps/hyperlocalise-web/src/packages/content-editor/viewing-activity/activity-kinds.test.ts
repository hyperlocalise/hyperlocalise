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

import { classifySegmentActivity } from "./activity-kinds";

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
    for (const eventType of [
      "string_segment_commented",
      "string_segment_comments_deleted",
    ] as const) {
      expect(classifySegmentActivity(entry("6", eventType, "2026-12-01"))).toBe("comment");
    }
    expect(classifySegmentActivity(entry("7", "string_segment_locked", "2026-12-01"))).toBe("lock");
  });
});
