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
import type { ReactElement } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

import type { IssueTrackerMenuFailure } from "@/components/issue-tracker/use-issue-tracker-menu";
import { useFailureNotice, WithFailureNotice } from "@/components/ui/failure-notice";
import {
  IssueTrackerIcon,
  type IssueTrackerName,
} from "@/components/issue-tracker/issue-tracker-icon";
import { PropertyPill } from "@/components/ui/property-menu";
import { StatusPanelControl, StatusPanelRow } from "@/components/ui/status-panel";
import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";
import type { QueryIssue, TrackerIssue } from "@/lib/go-svc/go-svc-dev-tools-api";

import { IssuePanelLink } from "./issue-panel-link";

export type IssueTrackerRowProps = {
  organizationSlug: string;
  projectId: string;
  issue: GoSvcIssueSheetIssue;
  disabled: boolean;
};

/** The query's issue in a tracker, or the menu to make one while the query is open. */
export function IssueTrackerRow({
  issue,
  disabled,
  organizationSlug,
  projectId,
  tracker,
  trackerIssue,
  messages,
  menu,
}: IssueTrackerRowProps & {
  tracker: IssueTrackerName;
  trackerIssue: TrackerIssue | null | undefined;
  messages: Record<"trigger" | "link" | "sent" | "alreadySent" | "openIssue", MessageDescriptor>;
  menu: (parts: {
    trigger: (state: { sending: boolean }) => ReactElement;
    /** Tells the person about the issue and shows it here. */
    onCreated: (created: QueryIssue, destination: string) => Promise<void>;
    failure: IssueTrackerMenuFailure;
  }) => ReactElement;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  const queryClient = useQueryClient();

  if (trackerIssue) {
    return (
      <StatusPanelRow
        icon={<IssueTrackerIcon tracker={tracker} />}
        label={
          <IssuePanelLink href={trackerIssue.url} newTab>
            <FormattedMessage {...messages.link} values={{ identifier: trackerIssue.identifier }} />
          </IssuePanelLink>
        }
      />
    );
  }
  const isOpen = issue.status === "open" || issue.status === "in_progress";
  if (!issue.canSendToIssueTracker || !isOpen) return null;

  async function onCreated({ issue: created, alreadySent }: QueryIssue, destination: string) {
    const { identifier } = created;
    toast.success(
      intl.formatMessage(alreadySent ? messages.alreadySent : messages.sent, {
        identifier,
        destination,
      }),
      {
        action: {
          label: intl.formatMessage(messages.openIssue, { identifier }),
          onClick: () => window.open(created.url, "_blank", "noopener,noreferrer"),
        },
      },
    );
    await queryClient.invalidateQueries({
      queryKey: ["issue-detail", organizationSlug, projectId],
    });
  }

  return (
    <StatusPanelControl>
      <WithFailureNotice notice={failure.notice}>
        {menu({
          onCreated,
          failure,
          trigger: ({ sending }) => (
            <PropertyPill
              icon={<IssueTrackerIcon tracker={tracker} />}
              empty
              disabled={disabled || sending}
            >
              <FormattedMessage {...messages.trigger} />
            </PropertyPill>
          ),
        })}
      </WithFailureNotice>
    </StatusPanelControl>
  );
}
