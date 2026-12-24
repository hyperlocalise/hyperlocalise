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
import { type Timestamp, timestampMs } from "@bufbuild/protobuf/wkt";

import type { Query } from "./gen/harmonia/v1/entities_pb";
import type { NewerQuery } from "./use-synced-queries";

/** Times as REST gives them, to the microsecond, so that the two compare as text. */
export function isoTime(time: Timestamp | undefined) {
  const toMillisecond = new Date(time ? timestampMs(time) : 0).toISOString().slice(0, -1);
  const microseconds = Math.floor((time?.nanos ?? 0) / 1000) % 1000;
  return `${toMillisecond}${String(microseconds).padStart(3, "0")}Z`;
}

function parseValue(json: string): unknown {
  try {
    return JSON.parse(json);
  } catch {
    return null;
  }
}

/** The fields of a query that sync, as REST gives them. */
export function syncedIssueFields(query: Query) {
  return {
    title: query.title,
    description: query.description,
    issueType: query.issueType,
    status: query.status,
    targetLocale: query.targetLocale || null,
    sourcePath: query.sourcePath || null,
    segmentId: query.segmentId || null,
    translationKeyId: query.translationKeyId || null,
    linkedCommentId: query.linkedCommentId || null,
    linkedAgentRunId: query.linkedAgentRunId || null,
    linkKind: query.linkKind || null,
    linkLabel: query.linkLabel || null,
    linkUrl: query.linkUrl || null,
    templateKey: query.templateKey || null,
    assigneeUserId: query.assigneeUserId || null,
    reporter: query.reporterName || null,
    assignee: query.assigneeName || null,
    key: query.keyName || null,
    sourceText: query.sourceText || null,
    updatedAt: isoTime(query.updatedAt),
    resolvedAt: query.resolvedAt ? isoTime(query.resolvedAt) : null,
    values: Object.fromEntries(
      Object.entries(query.values).map(([column, json]) => [column, parseValue(json)]),
    ),
  };
}

/** A list's rows, each with its synced fields when those are newer than the list. */
export function withSyncedFields<Issue extends { id: string }>(
  issues: readonly Issue[],
  newerQuery: NewerQuery,
  restReadAt: number,
): Issue[] {
  return issues.map((issue) => {
    const query = newerQuery(issue.id, restReadAt);
    return query ? { ...issue, ...syncedIssueFields(query) } : issue;
  });
}
