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
import type { ComponentProps } from "react";

import { failedRunPath } from "@/lib/notifications/failed-run-path";
import { glossaryReviewPath } from "@/lib/notifications/glossary-review-path";
import { guidelineDocumentPath } from "@/lib/notifications/guideline-document-path";
import { workspaceUpdatePath } from "@/lib/notifications/workspace-update-path";
import { taskNotificationPath } from "@/lib/projects/issue-sheet/task-notification-path";
import {
  InboxUpdateRow,
  type InboxAudience,
} from "@/packages/inbox/following-updates/inbox-update-row";
import type { InboxUpdate } from "@/packages/inbox/following-updates/inbox-updates";

function taskPath(organizationSlug: string, { notification, opens }: InboxUpdate) {
  const { jobId, payload, projectId, type } = notification;
  return opens && jobId
    ? taskNotificationPath({ organizationSlug, projectId, jobId, type, payload })
    : null;
}

/**
 * Where the button of an update leads. Members get one only for a string that waits for its fix, a
 * failed run, a guideline that lost its page, proposed terms, and news about a project or the workspace.
 */
function actionPath(organizationSlug: string, audience: InboxAudience, update: InboxUpdate) {
  const { kind, notification } = update;
  const { glossaryId, payload } = notification;
  if (kind === "runFailed") return failedRunPath(organizationSlug, payload);
  if (kind === "guidelineSourceFailed" && payload.guidelineDocumentId) {
    return guidelineDocumentPath(organizationSlug, payload.guidelineDocumentId);
  }
  if (kind === "termsWaiting" && glossaryId) {
    return glossaryReviewPath(organizationSlug, glossaryId);
  }
  const workspacePath = workspaceUpdatePath(organizationSlug, notification);
  if (workspacePath) return workspacePath;
  return audience === "vendor" || kind === "sentBack" || kind === "sourceChanged"
    ? taskPath(organizationSlug, update)
    : null;
}

/** An update under the bell, with links to what it is about. */
export function WorkspaceInboxUpdateRow({
  organizationSlug,
  ...props
}: Omit<ComponentProps<typeof InboxUpdateRow>, "actionLink" | "renderLink"> & {
  organizationSlug: string;
}) {
  const { audience, update } = props;
  // The Inbox page has the whole story of an update. It is closed to vendors.
  const href =
    audience === "member"
      ? `/org/${organizationSlug}/inbox/notifications/${update.notification.id}`
      : taskPath(organizationSlug, update);
  const actionHref = actionPath(organizationSlug, audience, update);
  return (
    <InboxUpdateRow
      {...props}
      renderLink={href ? (link) => <OrgNavLink href={href} prefetch={false} {...link} /> : null}
      actionLink={actionHref ? <OrgNavLink href={actionHref} prefetch={false} /> : null}
    />
  );
}
