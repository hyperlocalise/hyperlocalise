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
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";
import type { InboxNotification } from "@/components/app-shell/inbox-bell/inbox-updates";
import type { GoSvcInboxApi } from "@/lib/go-svc/go-svc-inbox-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { IssuePriority } from "@/packages/queries/tracking-queries/issue-list-state";

export type InboxIssueNotification = {
  id: string;
  organizationId: string;
  /** Empty for a glossary notification and an approval request, which belong to no project. */
  projectId: string;
  issueId: string | null;
  qaRunId?: string | null;
  jobId?: string | null;
  translationCommentId?: string | null;
  glossaryId?: string | null;
  priority: IssuePriority | null;
  type: IssueNotificationType;
  payload: {
    issueTitle: string;
    projectId?: string;
    errorCount?: number;
    errorsChange?: number;
    stringCount?: number;
    sourcePaths?: string[];
    branch?: string;
    errorCode?: string | null;
    /** `guideline_source_failed`: the guideline. */
    guidelineDocumentId?: string;
    visualWorkflowId?: string;
    automationId?: string;
    runId?: string;
    errorMessage?: string;
    commentId?: string;
    commentExcerpt?: string;
    previousStatus?: string;
    nextStatus?: string;
    previousAssigneeUserId?: string | null;
    nextAssigneeUserId?: string | null;
    jobKind?: string;
    dueAt?: string | null;
    interactionId?: string;
    targetLocale?: string | null;
    targetLocales?: string[];
    translationKeyId?: string;
    externalStringId?: string;
    sourcePath?: string;
    threadCommentId?: string;
    glossaryId?: string;
    glossaryName?: string;
    conceptId?: string;
    proposalCount?: number;
    reasonCode?: string;
    reviewNote?: string;
    declineReason?: string;
    previousDueAt?: string | null;
    urgent?: boolean;
    urgentFiles?: { id: string; path: string }[];
  };
  actor: {
    /** Absent from an older go-svc, which knows only people. */
    kind?: "user" | "agent";
    /** Empty for the agent. */
    userId: string;
    displayName: string;
    email: string | null;
    avatarUrl: string | null;
  } | null;
  /** The task as it is now. Missing from a go-svc that does not send it yet. */
  task?: InboxNotification["task"];
  /** A string sent back still waits for its fix. Null for every other kind. */
  needsFix?: boolean | null;
  approval?: InboxNotification["approval"];
  readAt: string | null;
  createdAt: string;
};

export type InboxNotificationsApi = {
  list(
    organizationSlug: string,
    options?: { unreadOnly?: boolean; limit?: number; offset?: number },
  ): Promise<{ notifications: InboxIssueNotification[]; total: number }>;
  unreadCount(organizationSlug: string): Promise<number>;
  markRead(
    organizationSlug: string,
    notificationId: string,
  ): Promise<{ id: string; readAt: string | null }>;
  markAllRead(organizationSlug: string): Promise<number>;
  /** Null when the notification does not exist, or its reader can no longer open what it is about. */
  getById(organizationSlug: string, notificationId: string): Promise<InboxIssueNotification | null>;
};

export function createInboxNotificationsApi(client: GoSvcInboxApi): InboxNotificationsApi {
  return {
    async list(organizationSlug, options = {}) {
      return client.listNotifications<InboxIssueNotification>(organizationSlug, {
        limit: options.limit ?? 50,
        offset: options.offset ?? 0,
        ...(options.unreadOnly ? { unreadOnly: true } : {}),
      });
    },

    async unreadCount(organizationSlug) {
      const body = await client.unreadCount(organizationSlug);
      return body.unreadCount;
    },

    async markRead(organizationSlug, notificationId) {
      const body = await client.markNotificationRead<{ id: string; readAt: string | null }>(
        organizationSlug,
        notificationId,
      );
      return body.notification;
    },

    async markAllRead(organizationSlug) {
      const body = await client.markAllNotificationsRead(organizationSlug);
      return body.markedCount;
    },

    async getById(organizationSlug, notificationId) {
      try {
        const body = await client.getNotification<InboxIssueNotification>(
          organizationSlug,
          notificationId,
        );
        return body.notification;
      } catch (error) {
        // 400: the id in the URL is not an id at all. 404: gone, or no longer the reader's to see.
        if (error instanceof GoSvcClientError && (error.status === 400 || error.status === 404)) {
          return null;
        }
        throw error;
      }
    },
  };
}

export {
  notificationsQueryKey,
  notificationsUnreadCountQueryKey,
} from "@/lib/notifications/inbox-query-keys";
