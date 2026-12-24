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
import { and, eq, inArray, or, sql } from "drizzle-orm";

import { isOrganizationAdminRole } from "@/api/auth/policy";
import { buildAccessibleProjectsWhere } from "@/api/auth/team-access";
import type { ApiAuthContext } from "@/api/auth/workos";
import { db, schema } from "@/lib/database/client";
import { isLegacyIssueUuid } from "@/lib/projects/issue-identifier/project-issue-identifier";
import type { IssueCommentAuthorKind } from "@/lib/database/schema/issue-sheet";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import { recordQueryChanges } from "@/lib/sync/query-changes";

import { AGENT_DISPLAY_NAME } from "./issue-comment-agent";
import { issueNotificationService } from "./issue-notification-service";
import { issueSubscriptionService } from "./issue-subscription-service";

export type IssueSheetCommentAuthor = {
  kind: IssueCommentAuthorKind;
  /** Null for the agent. */
  userId: string | null;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
};

export type IssueSheetComment = {
  id: string;
  issueId: string;
  projectId: string;
  organizationId: string;
  parentId: string | null;
  path: string;
  depth: number;
  body: string;
  author: IssueSheetCommentAuthor | null;
  mentionedUserIds: string[];
  mentionedIssueIds: string[];
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
};

export type IssueSheetCommentCreateInput = {
  body: string;
  parentId?: string;
  mentionedUserIds?: string[];
  mentionedIssueIds?: string[];
};

export type IssueSheetCommentUpdateInput = {
  body: string;
  mentionedUserIds?: string[];
  mentionedIssueIds?: string[];
};

export type IssueSheetCommentServiceError =
  | { code: "issue_not_found" }
  | { code: "comment_not_found" }
  | { code: "parent_not_found" }
  | { code: "forbidden" }
  | { code: "invalid_mentioned_users" }
  | { code: "invalid_mentioned_issues" };

export function canMutateComment(input: {
  authorUserId: string | null;
  actorUserId: string;
  role: OrganizationMembershipRole;
}): boolean {
  return input.authorUserId === input.actorUserId || isOrganizationAdminRole(input.role);
}

function formatDisplayName(row: {
  firstName: string | null;
  lastName: string | null;
  email: string | null;
}) {
  const name = [row.firstName, row.lastName].filter(Boolean).join(" ").trim();
  return name || row.email || "Unknown";
}

function toStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

type CommentRow = {
  id: string;
  organizationId: string;
  projectId: string;
  issueId: string;
  parentId: string | null;
  path: string;
  depth: number;
  body: string;
  authorUserId: string | null;
  authorKind: IssueCommentAuthorKind;
  mentionedUserIds: unknown;
  mentionedIssueIds: unknown;
  createdAt: Date;
  updatedAt: Date;
  authorFirstName: string | null;
  authorLastName: string | null;
  authorEmail: string | null;
  authorAvatarUrl: string | null;
};

function commentAuthor(row: CommentRow): IssueSheetCommentAuthor | null {
  if (row.authorKind === "agent") {
    return {
      kind: "agent",
      userId: null,
      displayName: AGENT_DISPLAY_NAME,
      email: null,
      avatarUrl: null,
    };
  }
  if (!row.authorUserId) {
    return null;
  }
  return {
    kind: "user",
    userId: row.authorUserId,
    displayName: formatDisplayName({
      firstName: row.authorFirstName,
      lastName: row.authorLastName,
      email: row.authorEmail,
    }),
    email: row.authorEmail,
    avatarUrl: row.authorAvatarUrl,
  };
}

export function mapIssueSheetCommentRow(
  row: CommentRow,
  actor: { userId: string; role: OrganizationMembershipRole },
): IssueSheetComment {
  const authorUserId = row.authorUserId;
  return {
    id: row.id,
    issueId: row.issueId,
    projectId: row.projectId,
    organizationId: row.organizationId,
    parentId: row.parentId,
    path: row.path,
    depth: row.depth,
    body: row.body,
    author: commentAuthor(row),
    mentionedUserIds: toStringArray(row.mentionedUserIds),
    mentionedIssueIds: toStringArray(row.mentionedIssueIds),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    // Nobody may put words in the agent's mouth.
    canEdit:
      row.authorKind !== "agent" &&
      canMutateComment({
        authorUserId,
        actorUserId: actor.userId,
        role: actor.role,
      }),
    canDelete: canMutateComment({
      authorUserId,
      actorUserId: actor.userId,
      role: actor.role,
    }),
  };
}

export const issueSheetCommentSelect = {
  id: schema.issueSheetComments.id,
  organizationId: schema.issueSheetComments.organizationId,
  projectId: schema.issueSheetComments.projectId,
  issueId: schema.issueSheetComments.issueId,
  parentId: schema.issueSheetComments.parentId,
  path: schema.issueSheetComments.path,
  depth: schema.issueSheetComments.depth,
  body: schema.issueSheetComments.body,
  authorUserId: schema.issueSheetComments.authorUserId,
  authorKind: schema.issueSheetComments.authorKind,
  mentionedUserIds: schema.issueSheetComments.mentionedUserIds,
  mentionedIssueIds: schema.issueSheetComments.mentionedIssueIds,
  createdAt: schema.issueSheetComments.createdAt,
  updatedAt: schema.issueSheetComments.updatedAt,
  authorFirstName: schema.users.firstName,
  authorLastName: schema.users.lastName,
  authorEmail: schema.users.email,
  authorAvatarUrl: schema.users.avatarUrl,
};

/**
 * The last part of a comment's path. Microsecond epoch from Postgres keeps lexicographic order when
 * inserts share the same JavaScript millisecond.
 */
export const commentPathSegmentSql = sql`lpad(((extract(epoch from ${schema.issueSheetComments.createdAt}) * 1000000)::bigint)::text, 20, '0') || '_' || ${schema.issueSheetComments.id}::text`;

export class IssueSheetCommentService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "projects.issue-sheet.comments");
  }

  private async findIssue(input: { organizationId: string; projectId: string; issueId: string }) {
    const [issue] = await this.database
      .select({
        id: schema.issueSheetIssues.id,
        organizationId: schema.issueSheetIssues.organizationId,
        projectId: schema.issueSheetIssues.projectId,
      })
      .from(schema.issueSheetIssues)
      .where(
        and(
          isLegacyIssueUuid(input.issueId)
            ? eq(schema.issueSheetIssues.id, input.issueId)
            : eq(schema.issueSheetIssues.identifier, input.issueId),
          eq(schema.issueSheetIssues.organizationId, input.organizationId),
          eq(schema.issueSheetIssues.projectId, input.projectId),
        ),
      )
      .limit(1);
    return issue ?? null;
  }

  private async validateMentions(input: {
    auth: ApiAuthContext;
    mentionedUserIds: string[];
    mentionedIssueIds: string[];
  }): Promise<IssueSheetCommentServiceError | null> {
    const organizationId = input.auth.organization.localOrganizationId;

    if (input.mentionedUserIds.length > 0) {
      const members = await this.database
        .select({ userId: schema.organizationMemberships.userId })
        .from(schema.organizationMemberships)
        .where(
          and(
            eq(schema.organizationMemberships.organizationId, organizationId),
            inArray(schema.organizationMemberships.userId, input.mentionedUserIds),
          ),
        );
      if (members.length !== new Set(input.mentionedUserIds).size) {
        return { code: "invalid_mentioned_users" };
      }
    }

    if (input.mentionedIssueIds.length > 0) {
      // Match mention-suggestions: only issues in projects the actor can access.
      const accessibleProjectsWhere = await buildAccessibleProjectsWhere(input.auth, {
        includeGrants: true,
      });
      const issues = await this.database
        .select({ id: schema.issueSheetIssues.id })
        .from(schema.issueSheetIssues)
        .innerJoin(schema.projects, eq(schema.issueSheetIssues.projectId, schema.projects.id))
        .where(
          and(
            eq(schema.issueSheetIssues.organizationId, organizationId),
            inArray(schema.issueSheetIssues.id, input.mentionedIssueIds),
            accessibleProjectsWhere,
          ),
        );
      if (issues.length !== new Set(input.mentionedIssueIds).size) {
        return { code: "invalid_mentioned_issues" };
      }
    }

    return null;
  }

  async create(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    actorUserId: string;
    role: OrganizationMembershipRole;
    auth: ApiAuthContext;
    body: IssueSheetCommentCreateInput;
  }): Promise<
    { ok: true; value: IssueSheetComment } | { ok: false; error: IssueSheetCommentServiceError }
  > {
    const issue = await this.findIssue(input);
    if (!issue) {
      return { ok: false, error: { code: "issue_not_found" } };
    }
    const issueId = issue.id;

    const mentionedUserIds = [...new Set(input.body.mentionedUserIds ?? [])];
    const mentionedIssueIds = [...new Set(input.body.mentionedIssueIds ?? [])];
    const mentionError = await this.validateMentions({
      auth: input.auth,
      mentionedUserIds,
      mentionedIssueIds,
    });
    if (mentionError) {
      return { ok: false, error: mentionError };
    }

    let parentPath: string | null = null;
    let depth = 0;

    if (input.body.parentId) {
      const [parent] = await this.database
        .select({
          id: schema.issueSheetComments.id,
          path: schema.issueSheetComments.path,
          depth: schema.issueSheetComments.depth,
        })
        .from(schema.issueSheetComments)
        .where(
          and(
            eq(schema.issueSheetComments.id, input.body.parentId),
            eq(schema.issueSheetComments.issueId, issueId),
            eq(schema.issueSheetComments.organizationId, input.organizationId),
            eq(schema.issueSheetComments.projectId, input.projectId),
          ),
        )
        .limit(1);

      if (!parent) {
        return { ok: false, error: { code: "parent_not_found" } };
      }
      parentPath = parent.path;
      depth = parent.depth + 1;
    }

    const comment = await this.database.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(schema.issueSheetComments)
        .values({
          organizationId: input.organizationId,
          projectId: input.projectId,
          issueId,
          parentId: input.body.parentId ?? null,
          path: "pending",
          depth,
          authorUserId: input.actorUserId,
          body: input.body.body,
          mentionedUserIds,
          mentionedIssueIds,
        })
        .returning({
          id: schema.issueSheetComments.id,
        });

      if (!inserted) {
        throw new Error("failed_to_insert_comment");
      }

      await tx
        .update(schema.issueSheetComments)
        .set({
          path: parentPath
            ? sql`${parentPath} || '.' || ${commentPathSegmentSql}`
            : commentPathSegmentSql,
        })
        .where(eq(schema.issueSheetComments.id, inserted.id));
      await recordQueryChanges(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        actor: { actorKind: "user", actorUserId: input.actorUserId },
        kind: "query_reply",
        ids: [inserted.id],
      });

      const [row] = await tx
        .select(issueSheetCommentSelect)
        .from(schema.issueSheetComments)
        .leftJoin(schema.users, eq(schema.issueSheetComments.authorUserId, schema.users.id))
        .where(eq(schema.issueSheetComments.id, inserted.id))
        .limit(1);

      await issueSubscriptionService.subscribe({
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId,
        userId: input.actorUserId,
        database: tx,
      });
      await issueSubscriptionService.subscribeMany({
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId,
        userIds: mentionedUserIds,
        requireProjectAccess: true,
        database: tx,
      });

      return row;
    });

    if (!comment) {
      return { ok: false, error: { code: "comment_not_found" } };
    }

    this.log.debug(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId,
        commentId: comment.id,
        depth: comment.depth,
      },
      "created issue sheet comment",
    );

    await issueNotificationService.safeFanOut("comment_created", () =>
      issueNotificationService.notifyCommentCreated({
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId,
        actorUserId: input.actorUserId,
        commentId: comment.id,
        commentBody: input.body.body,
        mentionedUserIds,
      }),
    );

    return {
      ok: true,
      value: mapIssueSheetCommentRow(comment, { userId: input.actorUserId, role: input.role }),
    };
  }

  async update(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    commentId: string;
    actorUserId: string;
    role: OrganizationMembershipRole;
    auth: ApiAuthContext;
    body: IssueSheetCommentUpdateInput;
  }): Promise<
    { ok: true; value: IssueSheetComment } | { ok: false; error: IssueSheetCommentServiceError }
  > {
    const issue = await this.findIssue(input);
    if (!issue) {
      return { ok: false, error: { code: "issue_not_found" } };
    }
    const issueId = issue.id;

    const [existing] = await this.database
      .select({
        id: schema.issueSheetComments.id,
        authorUserId: schema.issueSheetComments.authorUserId,
        authorKind: schema.issueSheetComments.authorKind,
        mentionedUserIds: schema.issueSheetComments.mentionedUserIds,
      })
      .from(schema.issueSheetComments)
      .where(
        and(
          eq(schema.issueSheetComments.id, input.commentId),
          eq(schema.issueSheetComments.issueId, issueId),
          eq(schema.issueSheetComments.organizationId, input.organizationId),
          eq(schema.issueSheetComments.projectId, input.projectId),
        ),
      )
      .limit(1);

    if (!existing) {
      return { ok: false, error: { code: "comment_not_found" } };
    }

    if (
      existing.authorKind === "agent" ||
      !canMutateComment({
        authorUserId: existing.authorUserId,
        actorUserId: input.actorUserId,
        role: input.role,
      })
    ) {
      return { ok: false, error: { code: "forbidden" } };
    }

    const mentionedUserIds = [...new Set(input.body.mentionedUserIds ?? [])];
    const mentionedIssueIds = [...new Set(input.body.mentionedIssueIds ?? [])];
    const mentionError = await this.validateMentions({
      auth: input.auth,
      mentionedUserIds,
      mentionedIssueIds,
    });
    if (mentionError) {
      return { ok: false, error: mentionError };
    }

    await this.database.transaction(async (tx) => {
      await tx
        .update(schema.issueSheetComments)
        .set({
          body: input.body.body,
          mentionedUserIds,
          mentionedIssueIds,
          updatedAt: new Date(),
        })
        .where(eq(schema.issueSheetComments.id, existing.id));
      await recordQueryChanges(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        actor: { actorKind: "user", actorUserId: input.actorUserId },
        kind: "query_reply",
        ids: [existing.id],
      });
    });

    const [row] = await this.database
      .select(issueSheetCommentSelect)
      .from(schema.issueSheetComments)
      .leftJoin(schema.users, eq(schema.issueSheetComments.authorUserId, schema.users.id))
      .where(eq(schema.issueSheetComments.id, existing.id))
      .limit(1);

    if (!row) {
      return { ok: false, error: { code: "comment_not_found" } };
    }

    await issueSubscriptionService.subscribeMany({
      organizationId: input.organizationId,
      projectId: input.projectId,
      issueId,
      userIds: mentionedUserIds,
      requireProjectAccess: true,
    });

    const previousMentionedUserIds = new Set(toStringArray(existing.mentionedUserIds));
    const addedMentionedUserIds = mentionedUserIds.filter(
      (userId) => !previousMentionedUserIds.has(userId),
    );

    await issueNotificationService.safeFanOut("comment_mentions_added", () =>
      issueNotificationService.notifyMentions({
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId,
        actorUserId: input.actorUserId,
        commentId: existing.id,
        commentBody: input.body.body,
        mentionedUserIds: addedMentionedUserIds,
      }),
    );

    return {
      ok: true,
      value: mapIssueSheetCommentRow(row, { userId: input.actorUserId, role: input.role }),
    };
  }

  async delete(input: {
    organizationId: string;
    projectId: string;
    issueId: string;
    commentId: string;
    actorUserId: string;
    role: OrganizationMembershipRole;
  }): Promise<{ ok: true } | { ok: false; error: IssueSheetCommentServiceError }> {
    const issue = await this.findIssue(input);
    if (!issue) {
      return { ok: false, error: { code: "issue_not_found" } };
    }
    const issueId = issue.id;

    const [existing] = await this.database
      .select({
        id: schema.issueSheetComments.id,
        authorUserId: schema.issueSheetComments.authorUserId,
        authorKind: schema.issueSheetComments.authorKind,
      })
      .from(schema.issueSheetComments)
      .where(
        and(
          eq(schema.issueSheetComments.id, input.commentId),
          eq(schema.issueSheetComments.issueId, issueId),
          eq(schema.issueSheetComments.organizationId, input.organizationId),
          eq(schema.issueSheetComments.projectId, input.projectId),
        ),
      )
      .limit(1);

    if (!existing) {
      return { ok: false, error: { code: "comment_not_found" } };
    }

    if (
      !canMutateComment({
        authorUserId: existing.authorUserId,
        actorUserId: input.actorUserId,
        role: input.role,
      })
    ) {
      return { ok: false, error: { code: "forbidden" } };
    }

    await this.database.transaction(async (tx) => {
      // The database deletes the replies under it too. Their paths start with this one's.
      const comments = schema.issueSheetComments;
      const [current] = await tx
        .select({ path: comments.path })
        .from(comments)
        .where(eq(comments.id, existing.id))
        .for("update");
      if (!current) return;
      const thread = await tx
        .select({ id: comments.id })
        .from(comments)
        .where(
          and(
            eq(comments.issueId, issueId),
            or(
              eq(comments.id, existing.id),
              sql`starts_with(${comments.path}, ${`${current.path}.`})`,
            ),
          ),
        );
      await tx.delete(comments).where(eq(comments.id, existing.id));
      await recordQueryChanges(tx, {
        organizationId: input.organizationId,
        projectId: input.projectId,
        actor: { actorKind: "user", actorUserId: input.actorUserId },
        kind: "query_reply",
        ids: thread.map(({ id }) => id),
        deleted: true,
      });
    });

    this.log.debug(
      {
        organizationId: input.organizationId,
        projectId: input.projectId,
        issueId,
        commentId: input.commentId,
      },
      "deleted issue sheet comment",
    );

    return { ok: true };
  }
}
