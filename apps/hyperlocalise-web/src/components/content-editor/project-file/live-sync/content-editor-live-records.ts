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
import type { Timestamp } from "@bufbuild/protobuf/wkt";

import type {
  ProjectFileContentEditorComment,
  ProjectFileContentEditorTranslation,
} from "@/api/routes/project/project.schema";
import {
  CommentType,
  TranslationOrigin,
  TranslationStatus,
  type Comment,
  type Key,
  type Translation,
} from "@/lib/harmonia/gen/harmonia/v1/entities_pb";

import type { ContentEditorLiveRow } from "../queue-sync/content-editor-live-row";

const statuses = {
  [TranslationStatus.UNSPECIFIED]: undefined,
  [TranslationStatus.DRAFT]: "draft",
  [TranslationStatus.NEEDS_REVIEW]: "needs_review",
  [TranslationStatus.APPROVED]: "approved",
  [TranslationStatus.REJECTED]: "rejected",
} as const;

const origins = {
  [TranslationOrigin.UNSPECIFIED]: undefined,
  [TranslationOrigin.MACHINE]: "machine",
  [TranslationOrigin.MACHINE_POST_EDITED]: "machine_post_edited",
  [TranslationOrigin.HUMAN]: "human",
  [TranslationOrigin.UNKNOWN]: "unknown",
  [TranslationOrigin.MEMORY]: "memory",
} as const;

/** A synced translation in the shape go-svc's REST routes send it, without QA. */
export function targetFromRecord(record: Translation): ProjectFileContentEditorTranslation {
  const status = statuses[record.status];
  const origin = origins[record.origin];
  return {
    version: Number(record.version),
    revision: String(record.version),
    text: record.text,
    // A translation the server has not confirmed yet has no id.
    externalTranslationId: record.id || null,
    isApproved: status === "approved",
    ...(status ? { status } : {}),
    ...(origin ? { origin } : {}),
    ...(record.sourceOutdated ? { sourceOutdated: true } : {}),
  };
}

/** go-svc's format, to the microsecond, so a comment read both ways is the same. */
function isoTime(time: Timestamp | undefined): string | null {
  if (!time) return null;
  const seconds = new Date(Number(time.seconds) * 1000).toISOString().slice(0, 19);
  const micros = String(Math.floor(time.nanos / 1000)).padStart(6, "0");
  return `${seconds}.${micros}Z`;
}

/** What decides who may do what with a comment; the same rules as go-svc's SetCommentRights. */
export type ContentEditorCommentViewer = {
  userId: string;
  /** Names the person's own comments until the server has them. */
  userName?: string;
  taskScoped: boolean;
  canEdit: boolean;
  canApprove: boolean;
  /** Whether they may change and delete strings, and so delete anyone's comments. */
  canManage: boolean;
};

function canResolve(comment: Comment, viewer: ContentEditorCommentViewer) {
  if (viewer.taskScoped || comment.parentId || !viewer.canEdit) return false;
  if (!comment.authorUserId && comment.type === CommentType.ISSUE) return true;
  return comment.authorUserId === viewer.userId || viewer.canApprove;
}

function canEdit(comment: Comment, viewer: ContentEditorCommentViewer) {
  return (
    // The server does not know a comment without a version yet.
    comment.version > BigInt(0) &&
    comment.type === CommentType.COMMENT &&
    viewer.canEdit &&
    comment.authorUserId === viewer.userId
  );
}

function canDelete(comment: Comment, viewer: ContentEditorCommentViewer) {
  return (
    canEdit(comment, viewer) ||
    (comment.type === CommentType.COMMENT && viewer.canManage && !viewer.taskScoped)
  );
}

/**
 * One string's comments in the shape go-svc's REST route sends them: oldest first, without the
 * review issues a query already tracks. The feed never carries an email address, which REST shows
 * for people without a name, so `previous` keeps the one a comment was already shown with.
 */
export function commentsFromRecords(
  records: readonly Comment[],
  viewer: ContentEditorCommentViewer,
  previous?: readonly ProjectFileContentEditorComment[],
): ProjectFileContentEditorComment[] {
  const authors = new Map(
    previous?.map((comment) => [comment.externalCommentId, comment.author ?? null]),
  );
  const ownName = (userId: string) => (userId === viewer.userId && viewer.userName) || null;
  return records
    .filter((record) => !(record.type === CommentType.ISSUE && record.linkedToQuery))
    .map((record) => ({
      externalCommentId: record.id,
      type: record.type === CommentType.ISSUE ? ("issue" as const) : ("comment" as const),
      status: record.status || null,
      text: record.text,
      createdAt: isoTime(record.createdAt),
      locale: record.locale,
      author: record.authorName || authors.get(record.id) || ownName(record.authorUserId),
      authorUserId: record.authorUserId || null,
      parentCommentId: record.parentId || null,
      canResolve: canResolve(record, viewer),
      editedAt: isoTime(record.editedAt),
      canEdit: canEdit(record, viewer),
      canDelete: canDelete(record, viewer),
      mentionedUserIds: record.mentionedUserIds,
      resolvedAt: isoTime(record.resolvedAt),
      resolvedBy: record.resolvedByName || ownName(record.resolvedByUserId),
    }))
    .sort((left, right) => (left.createdAt ?? "").localeCompare(right.createdAt ?? ""));
}

export function liveRowFromRecord(key: Key, isLocked: boolean): ContentEditorLiveRow {
  return {
    sourceText: key.sourceText,
    context: key.context,
    maxLength: key.maxLength,
    tags: key.tags,
    designUrl: key.designUrl,
    isHidden: key.hidden,
    isLocked,
    sourceReviewPending: key.sourceReviewPending,
  };
}
