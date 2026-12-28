"use client";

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
import type {
  IssueRelationshipPresentedKind,
  IssueRelationshipRequestKind,
} from "./issue-relationship";

export type IssueCommentAuthor = {
  /** Absent from an older go-svc, which knows only people. */
  kind?: "user" | "agent";
  /** Null for the agent. */
  userId: string | null;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
};

/** Where the reply of the agent this comment mentions stands. */
export type IssueCommentAgentReply = {
  status: "queued" | "running" | "done" | "failed";
  errorCode: string | null;
  replyCommentId: string | null;
};

export type IssueComment = {
  id: string;
  issueId: string;
  projectId: string;
  organizationId: string;
  parentId: string | null;
  path: string;
  depth: number;
  body: string;
  author: IssueCommentAuthor | null;
  mentionedUserIds: string[];
  mentionedIssueIds: string[];
  createdAt: string;
  updatedAt: string;
  canEdit: boolean;
  canDelete: boolean;
  /** Present on a comment that asked the agent. */
  agentReply?: IssueCommentAgentReply;
};

export type IssueActivityUser = {
  userId: string;
  displayName: string;
  email: string | null;
  avatarUrl: string | null;
};

type IssueActivityBase = {
  id: string;
  actor: IssueActivityUser | null;
  createdAt: string;
};

export type IssueActivityRelatedIssue = {
  issueId: string;
  title: string | null;
};

export type IssueActivity =
  | (IssueActivityBase & {
      type: "assignee_changed";
      previousAssignee: IssueActivityUser | null;
      nextAssignee: IssueActivityUser | null;
    })
  | (IssueActivityBase & {
      type: "issue_created";
    })
  | (IssueActivityBase & {
      type: "status_changed";
      previousStatus: string;
      nextStatus: string;
    })
  | (IssueActivityBase & {
      type: "issue_type_changed";
      previousIssueType: string;
      nextIssueType: string;
    })
  | (IssueActivityBase & {
      type: "priority_changed";
      previousPriority: string | null;
      nextPriority: string;
    })
  | (IssueActivityBase & {
      type: "relationship_added";
      relationshipKind: IssueRelationshipRequestKind;
      relatedIssue: IssueActivityRelatedIssue;
    })
  | (IssueActivityBase & {
      type: "relationship_removed";
      // Removal can be actioned from either side, so this can also be "duplicate".
      relationshipKind: IssueRelationshipPresentedKind;
      relatedIssue: IssueActivityRelatedIssue;
    });

/** What happened to a query, and what people said about it, oldest first. */
export type IssueFeedItem =
  | { kind: "activity"; activity: IssueActivity }
  | {
      kind: "comment_thread";
      root: IssueComment;
      replies: IssueComment[];
    };

export type IssueCurrentAgentReply = IssueCommentAgentReply & {
  /** The comment that asked for it. */
  askedInCommentId: string;
};
