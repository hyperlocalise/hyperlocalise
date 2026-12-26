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

/**
 * Changes to a project's content: source files, strings, translations, comments and queries, and a
 * file or project reaching 100% in a locale. Database triggers write all but the last group to
 * `content_change_events` (see `drizzle/*_content_change_events_triggers.sql` and `*_comment_query_webhook_events.sql`), so every writer
 * (go-svc, the public API, jobs, imports, the web app) is covered. The pump in
 * `content-change-event-pump.ts` writes the progress events. Keep the list in step with
 * `ContentEventTypes` in `internal/webhookendpoint/webhookendpoint.go`.
 */
export const CONTENT_CHANGE_EVENT_TYPES = [
  "source_file.uploaded",
  "string.added",
  "string.updated",
  "string.deleted",
  "translation.updated",
  "translation.approved",
  "translation.deleted",
  "comment.added",
  "query.added",
  "file.translated",
  "file.approved",
  "project.translated",
  "project.approved",
] as const;

export type ContentChangeEventType = (typeof CONTENT_CHANGE_EVENT_TYPES)[number];

/** Events the pump writes when a file or project reaches 100% in a locale. */
export const CONTENT_PROGRESS_EVENT_TYPES = [
  "file.translated",
  "file.approved",
  "project.translated",
  "project.approved",
] as const satisfies readonly ContentChangeEventType[];

export type ContentProgressEventType = (typeof CONTENT_PROGRESS_EVENT_TYPES)[number];

/** Events after which a file's or project's progress in a locale may have changed. */
export const CONTENT_PROGRESS_INPUT_EVENT_TYPES = [
  "string.added",
  "string.updated",
  "string.deleted",
  "translation.updated",
  "translation.approved",
  "translation.deleted",
] as const satisfies readonly ContentChangeEventType[];

/** The most IDs one string or translation event carries; a larger write is split into several. */
export const CONTENT_CHANGE_EVENT_MAX_IDS = 100;

export function isContentChangeEventType(value: string): value is ContentChangeEventType {
  return (CONTENT_CHANGE_EVENT_TYPES as readonly string[]).includes(value);
}

export function isContentProgressEventType(value: string): value is ContentProgressEventType {
  return (CONTENT_PROGRESS_EVENT_TYPES as readonly string[]).includes(value);
}

export function isContentProgressInputEventType(value: string): boolean {
  return (CONTENT_PROGRESS_INPUT_EVENT_TYPES as readonly string[]).includes(value);
}

/** One row of `content_change_events`, as the pump reads it. IDs only. */
export type ContentChangeEventRecord = {
  id: string;
  organizationId: string;
  projectId: string;
  type: ContentChangeEventType;
  branchName: string | null;
  /** The source file; null for strings added outside a file and for project events. */
  fileId: string | null;
  /** The source file version, on `source_file.uploaded`. */
  fileVersionId: string | null;
  /** The target locale, on translation, comment, query and progress events. */
  locale: string | null;
  /** The query that the comments of a `comment.added` event were written on. */
  queryId: string | null;
  /** The IDs of what changed: strings, translations, comments or queries. */
  entityIds: string[];
  /**
   * On translation, comment and query events, the string of each entry in `entityIds`, in the same
   * order. Empty for comments and queries that are not about a string.
   */
  stringIds: string[];
  occurredAt: Date;
};

/**
 * What a content change looks like to the outside: the body of an outbound webhook. IDs only:
 * never add source text, translations, keys, file names or user details here.
 */
export type ContentChangeEventPayload = {
  id: string;
  type: ContentChangeEventType;
  createdAt: string;
  data: {
    project: { id: string; branch: string | null };
    file?: { id: string; versionId?: string };
    locale?: string;
    strings?: { id: string }[];
    translations?: { id: string; stringId: string }[];
    /** On `comment.added`, the query the comments were written on. */
    query?: { id: string };
    comments?: { id: string; stringId?: string }[];
    queries?: { id: string; stringId?: string }[];
  };
};

function withStringIds(event: ContentChangeEventRecord): { id: string; stringId?: string }[] {
  return event.entityIds.map((id, index) => {
    const stringId = event.stringIds[index];
    return stringId ? { id, stringId } : { id };
  });
}

export function toContentChangeEventPayload(
  event: ContentChangeEventRecord,
): ContentChangeEventPayload {
  const data: ContentChangeEventPayload["data"] = {
    project: { id: event.projectId, branch: event.branchName },
  };
  if (event.fileId) {
    data.file = event.fileVersionId
      ? { id: event.fileId, versionId: event.fileVersionId }
      : { id: event.fileId };
  }
  if (event.locale) {
    data.locale = event.locale;
  }
  switch (event.type) {
    case "string.added":
    case "string.updated":
    case "string.deleted":
      data.strings = event.entityIds.map((id) => ({ id }));
      break;
    case "translation.updated":
    case "translation.approved":
    case "translation.deleted":
      data.translations = event.entityIds.map((id, index) => ({
        id,
        stringId: event.stringIds[index] ?? "",
      }));
      break;
    case "comment.added":
      if (event.queryId) {
        data.query = { id: event.queryId };
      }
      data.comments = withStringIds(event);
      break;
    case "query.added":
      data.queries = withStringIds(event);
      break;
    case "source_file.uploaded":
    case "file.translated":
    case "file.approved":
    case "project.translated":
    case "project.approved":
      break;
  }
  return {
    id: event.id,
    type: event.type,
    createdAt: event.occurredAt.toISOString(),
    data,
  };
}
