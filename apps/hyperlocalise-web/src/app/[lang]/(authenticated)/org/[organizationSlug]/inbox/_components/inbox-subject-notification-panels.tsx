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
import Link from "next/link";
import type { ReactNode } from "react";
import { BriefcaseIcon, ChatTextIcon } from "@phosphor-icons/react/ssr";
import { useIntl } from "react-intl";

import { buildProjectPath } from "@/components/app-shell/navigation-config";
import { Button } from "@/components/ui/button";
import { buildProjectFileContentEditorAllFilesHref } from "@/lib/projects/project-file-content-editor-routing";

import type { InboxIssueNotification } from "./inbox-notifications-api";
import { inboxNotificationsMessages as messages } from "./inbox-notifications.messages";
import { getNotificationListItemVisual } from "./inbox-list-item-visuals";
import { formatRelativeTime } from "./inbox-types";

function PanelHeader({
  notification,
  icon,
}: {
  notification: InboxIssueNotification;
  icon: ReactNode;
}) {
  const intl = useIntl();
  const visual = getNotificationListItemVisual(notification.type, intl);
  return (
    <div className="flex items-start gap-3">
      <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
        {icon}
      </span>
      <div className="flex min-w-0 flex-col gap-0.5">
        <h2 className="text-base font-medium text-pretty text-foreground">
          {notification.payload.issueTitle}
        </h2>
        <p className="text-xs text-muted-foreground">
          {visual.typeIconLabel}
          {" · "}
          {formatRelativeTime(notification.createdAt, intl)}
        </p>
      </div>
    </div>
  );
}

/** A task was assigned to the reader, reached review, or is due soon or overdue. */
export function InboxJobNotificationPanel({
  notification,
  organizationSlug,
  summary,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
  /** The same line the list shows for this notification. */
  summary: string;
}) {
  const intl = useIntl();
  const locales = notification.payload.targetLocales ?? [];
  return (
    <section
      aria-label={intl.formatMessage(messages.jobPanelLabel)}
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5"
    >
      <div className="flex max-w-xl flex-col gap-4">
        <PanelHeader notification={notification} icon={<BriefcaseIcon className="size-4" />} />
        <div className="flex flex-col gap-1 text-sm leading-6 text-pretty text-foreground">
          <p>{summary}</p>
          {locales.length > 0 ? (
            <p className="text-muted-foreground">{intl.formatList(locales)}</p>
          ) : null}
        </div>
        {notification.jobId ? (
          <Button
            nativeButton={false}
            render={
              <Link
                href={buildProjectPath(
                  organizationSlug,
                  notification.projectId,
                  `jobs/${encodeURIComponent(notification.jobId)}`,
                )}
              />
            }
            size="sm"
            variant="outline"
            className="w-fit"
          >
            {intl.formatMessage(messages.openTask)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}

/** Someone mentioned the reader in a string comment, or replied in a thread they are in. */
export function InboxStringCommentNotificationPanel({
  notification,
  organizationSlug,
  summary,
}: {
  notification: InboxIssueNotification;
  organizationSlug: string;
  summary: string;
}) {
  const intl = useIntl();
  const { targetLocale, translationKeyId, commentExcerpt } = notification.payload;
  const editorHref = translationKeyId
    ? (() => {
        const href = buildProjectFileContentEditorAllFilesHref(
          organizationSlug,
          notification.projectId,
          targetLocale ?? null,
        );
        return `${href}&segment=${encodeURIComponent(translationKeyId)}`;
      })()
    : null;

  return (
    <section
      aria-label={intl.formatMessage(messages.stringPanelLabel)}
      className="flex h-full min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5"
    >
      <div className="flex max-w-xl flex-col gap-4">
        <PanelHeader notification={notification} icon={<ChatTextIcon className="size-4" />} />
        <div className="flex flex-col gap-2 text-sm leading-6 text-pretty text-foreground">
          <p>{summary}</p>
          {commentExcerpt ? (
            <blockquote className="rounded-md bg-muted px-3 py-2 text-foreground">
              {commentExcerpt}
            </blockquote>
          ) : null}
          {targetLocale ? (
            <p className="text-xs text-muted-foreground">
              {intl.formatMessage(messages.stringLocale, { locale: targetLocale })}
            </p>
          ) : null}
        </div>
        {editorHref ? (
          <Button
            nativeButton={false}
            render={<Link href={editorHref} />}
            size="sm"
            variant="outline"
            className="w-fit"
          >
            {intl.formatMessage(messages.openString)}
          </Button>
        ) : null}
      </div>
    </section>
  );
}
