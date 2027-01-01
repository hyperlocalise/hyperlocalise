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
import { OrgNavLink } from "@/components/app-shell/org-nav-link";
import { useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { guidelineSourceProblem } from "@/packages/guidelines/linking-notion-pages/guideline-source";
import { formatAutoTopupFailure } from "@/lib/billing/auto-topup-failure";
import { failedRunPath } from "@/lib/notifications/failed-run-path";
import { glossaryReviewPath } from "@/lib/notifications/glossary-review-path";
import { guidelineDocumentPath } from "@/lib/notifications/guideline-document-path";
import { workspaceUpdatePath } from "@/lib/notifications/workspace-update-path";
import { taskNotificationPath } from "@/lib/projects/issue-sheet/task-notification-path";
import { buildProjectFileContentEditorAllFilesHref } from "@/lib/projects/project-file-content-editor-routing";
import { relatedJobNotifications } from "@/packages/inbox/browsing-inbox/inbox-list-grouping";
import type { InboxIssueNotification } from "@/packages/inbox/browsing-inbox/inbox-notification";
import { commentNotificationSentence } from "@/packages/inbox/browsing-inbox/inbox-notification-preview";
import { inboxNotificationsMessages as messages } from "@/packages/inbox/browsing-inbox/inbox-notifications.messages";
import { isJobComment, isStringComment } from "@/packages/inbox/following-updates/inbox-updates";
import { ApprovalPanel } from "@/packages/inbox/reading-updates/approval-panel";
import {
  GlossaryProposalPanel,
  opensProposedTerm,
} from "@/packages/inbox/reading-updates/glossary-proposal-panel";
import { GlossaryReviewPanel } from "@/packages/inbox/reading-updates/glossary-review-panel";
import { GuidelineSourceFailedPanel } from "@/packages/inbox/reading-updates/guideline-source-failed-panel";
import { JobUpdatePanel } from "@/packages/inbox/reading-updates/job-update-panel";
import { QaUpdatePanel } from "@/packages/inbox/reading-updates/qa-update-panel";
import { RunFailedPanel } from "@/packages/inbox/reading-updates/run-failed-panel";
import { SourceChangedPanel } from "@/packages/inbox/reading-updates/source-changed-panel";
import { CommentPanel } from "@/packages/inbox/reading-updates/comment-panel";
import {
  isWorkspaceUpdate,
  WorkspaceUpdatePanel,
} from "@/packages/inbox/reading-updates/workspace-update-panel";
import { contentSyncRunError } from "@/packages/projects/syncing-content/content-sync-errors";

import { jobDetailLayoutHelpersMessages as jobKindMessages } from "../../projects/[projectId]/jobs/[jobId]/_components/job-detail-layout-helpers.messages";
import { HumanApprovalPanel } from "./human-approval-panel";

const JOB_KIND_LABELS: Record<string, MessageDescriptor> = {
  translation: jobKindMessages.kindTranslation,
  research: jobKindMessages.kindResearch,
  review: jobKindMessages.kindReview,
  proofread: jobKindMessages.kindProofread,
  sync: jobKindMessages.kindSync,
  asset_management: jobKindMessages.kindAssetManagement,
};

function formatJobKind(kind: string, intl: IntlShape): string {
  const label = JOB_KIND_LABELS[kind];
  if (label) {
    return intl.formatMessage(label);
  }
  const words = kind.replaceAll("_", " ");
  return `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
}

const linkTo = (href: string | null) => (href ? <OrgNavLink href={href} /> : null);

/** The task, or the string in its editor. Null when the notification is about no task. */
function taskHref(organizationSlug: string, notification: InboxIssueNotification) {
  const { jobId, payload, projectId, type } = notification;
  return jobId ? taskNotificationPath({ organizationSlug, projectId, jobId, type, payload }) : null;
}

function glossaryHref(organizationSlug: string, notification: InboxIssueNotification) {
  const glossaryId = notification.glossaryId ?? notification.payload.glossaryId;
  if (!glossaryId) return null;
  const glossary = `/org/${organizationSlug}/glossaries/${encodeURIComponent(glossaryId)}`;
  return opensProposedTerm(notification)
    ? `${glossary}/concepts/${encodeURIComponent(notification.payload.conceptId!)}`
    : glossary;
}

function sourceChangedHref(organizationSlug: string, notification: InboxIssueNotification) {
  const { targetLocale, sourcePaths = [], branch, translationKeyId } = notification.payload;
  const allFiles = buildProjectFileContentEditorAllFilesHref(
    organizationSlug,
    notification.projectId,
    targetLocale ?? null,
    { branch, sourcePaths },
  );
  const segment = translationKeyId ? `&segment=${encodeURIComponent(translationKeyId)}` : "";
  return `${allFiles}&queueFilter=source_changed${segment}`;
}

function stringHref(organizationSlug: string, notification: InboxIssueNotification) {
  const { targetLocale, translationKeyId } = notification.payload;
  return translationKeyId
    ? `${buildProjectFileContentEditorAllFilesHref(
        organizationSlug,
        notification.projectId,
        targetLocale ?? null,
      )}&segment=${encodeURIComponent(translationKeyId)}`
    : null;
}

/** The panel of a notification that is not about a query, with links to what it is about. */
export function InboxNotificationPanel({
  notification,
  notifications,
  organizationSlug,
}: {
  notification: InboxIssueNotification;
  /** Every loaded notification, to list the other ones about the same task. */
  notifications: InboxIssueNotification[];
  organizationSlug: string;
}) {
  const intl = useIntl();
  const { glossaryId, payload, type } = notification;

  if (type === "glossary_proposals_waiting") {
    return (
      <GlossaryReviewPanel
        notification={notification}
        link={linkTo(glossaryId ? glossaryReviewPath(organizationSlug, glossaryId) : null)}
      />
    );
  }
  if (glossaryId) {
    return (
      <GlossaryProposalPanel
        notification={notification}
        link={linkTo(glossaryHref(organizationSlug, notification))}
      />
    );
  }
  if (payload.interactionId) {
    return (
      <ApprovalPanel notification={notification}>
        <HumanApprovalPanel
          interactionId={payload.interactionId}
          organizationSlug={organizationSlug}
        />
      </ApprovalPanel>
    );
  }
  if (type === "run_failed") {
    return (
      <RunFailedPanel
        notification={notification}
        link={linkTo(failedRunPath(organizationSlug, payload))}
      />
    );
  }
  if (type === "guideline_source_failed") {
    return (
      <GuidelineSourceFailedPanel
        notification={notification}
        problem={guidelineSourceProblem(payload.errorCode, intl)}
        link={linkTo(
          payload.guidelineDocumentId
            ? guidelineDocumentPath(organizationSlug, payload.guidelineDocumentId)
            : null,
        )}
      />
    );
  }
  if (isWorkspaceUpdate(notification)) {
    return (
      <WorkspaceUpdatePanel
        notification={notification}
        reason={
          notification.type === "auto_topup_failed"
            ? formatAutoTopupFailure(intl, payload.errorCode)
            : contentSyncRunError({ ...payload, provider: payload.syncProvider }, intl)
        }
        link={linkTo(workspaceUpdatePath(organizationSlug, notification))}
      />
    );
  }
  const task = taskHref(organizationSlug, notification);
  if (type === "source_changed") {
    return (
      <SourceChangedPanel
        notification={notification}
        link={<OrgNavLink href={task ?? sourceChangedHref(organizationSlug, notification)} />}
      />
    );
  }
  if (isStringComment(notification) || isJobComment(notification)) {
    const actorName = notification.actor?.displayName || intl.formatMessage(messages.someone);
    return (
      <CommentPanel
        notification={notification}
        link={linkTo(task ?? stringHref(organizationSlug, notification))}
        summary={commentNotificationSentence(notification, actorName, intl)}
      />
    );
  }
  if (notification.jobId) {
    return (
      <JobUpdatePanel
        notification={notification}
        related={relatedJobNotifications(notifications, notification)}
        jobKindLabel={payload.jobKind ? formatJobKind(payload.jobKind, intl) : null}
        link={linkTo(task)}
      />
    );
  }
  return (
    <QaUpdatePanel
      notification={notification}
      link={<OrgNavLink href={buildProjectPath(organizationSlug, notification.projectId, "qa")} />}
    />
  );
}
