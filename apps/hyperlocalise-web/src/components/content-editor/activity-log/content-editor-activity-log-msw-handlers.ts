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
import { http, HttpResponse } from "msw";

import type { CatSegmentRevision } from "@/lib/go-svc/go-svc-cat-revisions.types";
import type { ActivityLogItem } from "@/lib/go-svc/go-svc-client.types";

const CAT_PATH = "*/v1/orgs/:organizationSlug/projects/:projectId/files/detail/cat";

function storyEntry(
  id: string,
  eventType: string,
  createdAt: string,
  displayName: string,
  payload: Record<string, unknown> = {},
): ActivityLogItem {
  return {
    id,
    eventType,
    createdAt,
    payload,
    actor: { credentialId: null, displayName, kind: "user", userId: `user-${displayName}` },
    target: { displayName: "messages.json", href: null, kind: "string_segment" },
  };
}

function storyRevision(
  id: string,
  text: string,
  createdAt: string,
  displayName: string,
  rest: Partial<CatSegmentRevision> = {},
): CatSegmentRevision {
  return {
    id,
    text,
    status: "needs_review",
    provenance: "manual",
    origin: "human",
    sourceJobId: null,
    operationId: null,
    restoredFromRevisionId: null,
    isCurrent: false,
    createdAt,
    actor: { kind: "user", displayName, userId: `user-${displayName}` },
    ...rest,
  };
}

/** A string's history for stories: translated, approved, then edited after approval. */
export const contentEditorActivityLogStoryHistory = {
  activityLogs: [
    storyEntry("activity-comment", "string_segment_commented", "2026-12-10T09:30:00.000Z", "Linh"),
    storyEntry(
      "activity-edit",
      "string_segment_translation_updated",
      "2026-12-10T09:20:00.000Z",
      "Linh",
      { revisionId: "revision-2" },
    ),
    storyEntry("activity-approve", "string_segment_approved", "2026-12-08T15:00:00.000Z", "Sam"),
    storyEntry(
      "activity-translate",
      "string_segment_translation_updated",
      "2026-12-08T11:00:00.000Z",
      "Sam",
      { revisionId: "revision-1" },
    ),
  ],
  revisions: [
    storyRevision(
      "revision-2",
      "Thẻ bảng điều khiển hiển thị số đánh giá còn cần phê duyệt.",
      "2026-12-10T09:20:00.000Z",
      "Linh",
      { isCurrent: true, origin: "machine_post_edited" },
    ),
    storyRevision(
      "revision-1",
      "Thẻ bảng điều khiển hiển thị số bản dịch cần duyệt.",
      "2026-12-08T11:00:00.000Z",
      "Sam",
      { origin: "machine_post_edited" },
    ),
    storyRevision(
      "revision-0",
      "Thẻ bảng điều khiển hiển thị số đánh giá.",
      "2026-12-07T16:02:00.000Z",
      "Agent",
      {
        provenance: "translation_job",
        origin: "machine",
        sourceJobId: "job-1",
        operationId: "job:job-1",
        actor: { kind: "agent", displayName: "Agent", userId: null },
      },
    ),
  ],
};

/** Serves the same history for every string, so the Activity panel has something to show. */
export const contentEditorActivityLogMswHandlers = [
  http.get(`${CAT_PATH}/activity-logs`, () =>
    HttpResponse.json({
      activityLogs: contentEditorActivityLogStoryHistory.activityLogs,
      nextCursor: null,
    }),
  ),
  http.get(`${CAT_PATH}/segments/:segmentId/revisions`, () =>
    HttpResponse.json({
      revisions: contentEditorActivityLogStoryHistory.revisions,
      nextCursor: null,
    }),
  ),
];
