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
import { and, eq, inArray, sql } from "drizzle-orm";

import { db, schema, type DatabaseTransaction } from "@/lib/database/client";
import { serializeErrorForLog } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { ProjectServiceBase } from "@/lib/projects/project-service-base";
import {
  lookupProjectFileStringRepositoryContext,
  lookupProjectStringContextForQuestion,
} from "@/lib/projects/string-context/project-string-context-service";
import { recordQueryChanges } from "@/lib/sync/query-changes";
import type { IssueAgentReplyEventData } from "@/lib/workflow/types";

import { formatAgentReplyBody } from "./issue-agent-reply-body";
import { issueNotificationService } from "./issue-notification-service";
import { commentPathSegmentSql } from "./issue-sheet-comment-service";

export type IssueAgentReplyResult =
  | { status: "done"; commentId: string }
  | { status: "failed"; errorCode: string }
  /** Another run has it, a newer try replaced it, or the comment was deleted. */
  | { status: "skipped" };

const REPLIES = schema.issueCommentAgentReplies;
const COMMENTS = schema.issueSheetComments;

/**
 * Runs the Hyperlocalise agent's reply to a query comment that mentions it. go-svc records the
 * reply and checks who may ask (apps/go-svc/issue-comment-agent-reply.go). The agent only reads:
 * it finds the string's context in the project's repositories and posts it under the comment.
 */
export class IssueAgentReplyService extends ProjectServiceBase {
  constructor(database: typeof db = db) {
    super(database, "projects.issue-sheet.agent-reply");
  }

  async run(event: IssueAgentReplyEventData): Promise<IssueAgentReplyResult> {
    const claimed = await this.database.transaction(async (tx) => {
      const [reply] = await tx
        .update(REPLIES)
        .set({ status: "running" })
        .where(and(this.isAttempt(event), eq(REPLIES.status, "queued")))
        .returning();
      if (reply) await this.recordChange(tx, reply);
      return reply;
    });
    if (!claimed) {
      return { status: "skipped" };
    }

    try {
      const request = await this.loadRequest(claimed);
      if (!request) {
        return await this.fail(event, "requester_unavailable");
      }
      const result = await this.lookUp(event, request);
      if (isErr(result)) {
        return await this.fail(event, result.error.code);
      }
      const body = formatAgentReplyBody(result.value.summary, request.string?.sourceText ?? null);
      if (!body) {
        return await this.fail(event, "agent_failed");
      }
      return await this.post(event, request, body);
    } catch (error) {
      this.log.error(
        { replyId: event.replyId, err: serializeErrorForLog(error) },
        "issue agent reply failed",
      );
      return this.fail(event, "agent_failed");
    }
  }

  async fail(event: IssueAgentReplyEventData, errorCode: string): Promise<IssueAgentReplyResult> {
    const failed = await this.database.transaction(async (tx) => {
      const [reply] = await tx
        .update(REPLIES)
        .set({ status: "failed", errorCode, completedAt: new Date() })
        .where(and(this.isAttempt(event), inArray(REPLIES.status, ["queued", "running"])))
        .returning();
      if (reply) await this.recordChange(tx, reply);
      return reply;
    });
    return failed ? { status: "failed", errorCode } : { status: "skipped" };
  }

  /** Live clients show the state of the agent's answer on the comment that asked for it. */
  private recordChange(
    tx: DatabaseTransaction,
    reply: typeof REPLIES.$inferSelect,
    answerId?: string,
  ) {
    return recordQueryChanges(tx, {
      organizationId: reply.organizationId,
      projectId: reply.projectId,
      actor: { actorKind: "agent", actorUserId: reply.requestedByUserId },
      kind: "query_reply",
      ids: [reply.requestCommentId, ...(answerId ? [answerId] : [])],
    });
  }

  private isAttempt(event: IssueAgentReplyEventData) {
    return and(
      eq(REPLIES.id, event.replyId),
      eq(REPLIES.organizationId, event.organizationId),
      eq(REPLIES.attempt, event.attempt),
    );
  }

  /** The question, the string it is about, and the member the search runs as. */
  private async loadRequest(reply: typeof REPLIES.$inferSelect) {
    if (!reply.requestedByUserId) {
      return null;
    }
    const issues = schema.issueSheetIssues;
    const keys = schema.projectTranslationKeys;
    const files = schema.repositorySourceFiles;
    const members = schema.organizationMemberships;
    const [row] = await this.database
      .select({
        comment: COMMENTS.body,
        title: issues.title,
        description: issues.description,
        issueSourcePath: issues.sourcePath,
        key: keys.key,
        sourceText: keys.sourceText,
        context: keys.context,
        branchName: keys.branchName,
        sourcePath: files.sourcePath,
        role: members.role,
        userId: schema.users.id,
        workosUserId: schema.users.workosUserId,
        email: schema.users.email,
      })
      .from(COMMENTS)
      .innerJoin(issues, eq(issues.id, COMMENTS.issueId))
      .innerJoin(
        members,
        and(
          eq(members.organizationId, reply.organizationId),
          eq(members.userId, reply.requestedByUserId),
        ),
      )
      .innerJoin(schema.users, eq(schema.users.id, members.userId))
      .leftJoin(
        keys,
        and(eq(keys.id, issues.translationKeyId), eq(keys.projectId, reply.projectId)),
      )
      .leftJoin(files, eq(files.id, keys.repositorySourceFileId))
      .where(
        and(
          eq(COMMENTS.id, reply.requestCommentId),
          eq(COMMENTS.organizationId, reply.organizationId),
        ),
      )
      .limit(1);
    if (!row) {
      return null;
    }

    return {
      organizationId: reply.organizationId,
      projectId: reply.projectId,
      question: {
        comment: row.comment,
        title: row.title,
        description: row.description,
        sourcePath: row.issueSourcePath,
      },
      string:
        row.key && row.sourceText?.trim() && row.sourcePath && row.branchName
          ? {
              key: row.key,
              sourceText: row.sourceText,
              sourcePath: row.sourcePath,
              branchName: row.branchName,
              context: row.context,
            }
          : null,
      member: {
        localUserId: row.userId,
        workosUserId: row.workosUserId,
        membershipRole: row.role,
        displayName: null,
        email: row.email,
      },
    };
  }

  /** The linked string's context, saved or searched for now, or a search for what the comment names. */
  private lookUp(
    event: IssueAgentReplyEventData,
    request: NonNullable<Awaited<ReturnType<IssueAgentReplyService["loadRequest"]>>>,
  ) {
    const { organizationId, projectId, string } = request;
    if (string) {
      return lookupProjectFileStringRepositoryContext({
        organizationId,
        projectId,
        ...request.member,
        repositoryFullName: null,
        branchName: string.branchName,
        sourcePath: string.sourcePath,
        key: string.key,
        text: string.sourceText,
        context: string.context,
      });
    }
    return lookupProjectStringContextForQuestion({
      organizationId,
      projectId,
      ...request.member,
      question: request.question,
      usageOperationKey: `issue-agent-reply:${event.replyId}:${event.attempt}`,
    });
  }

  private async post(
    event: IssueAgentReplyEventData,
    request: NonNullable<Awaited<ReturnType<IssueAgentReplyService["loadRequest"]>>>,
    body: string,
  ): Promise<IssueAgentReplyResult> {
    const posted = await this.database.transaction(async (tx) => {
      // Locked, so a retry or a deleted comment cannot leave two replies or a stray one.
      const [reply] = await tx
        .select()
        .from(REPLIES)
        .where(and(this.isAttempt(event), eq(REPLIES.status, "running")))
        .limit(1)
        .for("update");
      if (!reply) {
        return null;
      }
      const [parent] = await tx
        .select({ path: COMMENTS.path, depth: COMMENTS.depth })
        .from(COMMENTS)
        .where(eq(COMMENTS.id, reply.requestCommentId))
        .limit(1);
      if (!parent) {
        return null;
      }
      const [comment] = await tx
        .insert(COMMENTS)
        .values({
          organizationId: reply.organizationId,
          projectId: reply.projectId,
          issueId: reply.issueId,
          parentId: reply.requestCommentId,
          path: "pending",
          depth: parent.depth + 1,
          authorUserId: null,
          authorKind: "agent",
          body,
        })
        .returning({ id: COMMENTS.id });
      await tx
        .update(COMMENTS)
        .set({ path: sql`${parent.path} || '.' || ${commentPathSegmentSql}` })
        .where(eq(COMMENTS.id, comment.id));
      await tx
        .update(REPLIES)
        .set({
          status: "done",
          replyCommentId: comment.id,
          errorCode: null,
          completedAt: new Date(),
        })
        .where(eq(REPLIES.id, reply.id));
      await this.recordChange(tx, reply, comment.id);
      return { commentId: comment.id, issueId: reply.issueId };
    });
    if (!posted) {
      return { status: "skipped" };
    }

    try {
      await issueNotificationService.notifyAgentReplied({
        organizationId: request.organizationId,
        projectId: request.projectId,
        issueId: posted.issueId,
        commentId: posted.commentId,
        commentBody: body,
        recipientUserId: request.member.localUserId,
      });
    } catch (error) {
      // The reply is posted: a missed notification must not turn it into a failure.
      this.log.warn(
        { replyId: event.replyId, err: serializeErrorForLog(error) },
        "issue agent reply notification failed",
      );
    }
    return { status: "done", commentId: posted.commentId };
  }
}

export const issueAgentReplyService = new IssueAgentReplyService();
