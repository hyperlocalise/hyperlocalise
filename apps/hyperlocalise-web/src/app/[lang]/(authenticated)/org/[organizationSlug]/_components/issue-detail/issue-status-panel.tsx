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
import type { ReactNode } from "react";
import { ArrowUpRightIcon, LinkSimpleIcon, TranslateIcon } from "@phosphor-icons/react";
import Link from "next/link";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Row } from "@/components/ui/layout/row";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import {
  StatusPanel,
  StatusPanelControl,
  StatusPanelGroup,
  StatusPanelItem,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { cn } from "@/lib/primitives/cn";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";
import type { GoSvcIssueSheetIssue } from "@/lib/go-svc/go-svc-client.types";

import { issueAgentReplyMessages } from "./issue-agent-reply-status.messages";
import { IssueAssigneePicker } from "./issue-assignee-picker";
import { useIssueDetailLinkScope } from "./issue-detail-link-scope";
import { issueDetailPanelMessages } from "./issue-detail-panel.messages";
import {
  buildIssueDetailHref,
  isExternalHttpUrl,
  issueStatusLabel,
  issueStatusValues,
} from "./issue-detail-utils";
import { issuePropertyControlClassName } from "./issue-property-control";
import { IssueStatusIcon } from "./issue-status-icon";
import { issueStatusPanelMessages as messages } from "./issue-status-panel.messages";
import type { AssignableIssueMember } from "./use-assignable-issue-members";
import type { IssueCommentAgentReply } from "./use-issue-comments";
import type { IssueRelationship } from "./use-issue-relationships-query";

const AGENT_REPLY_ROW = {
  queued: { status: "working" },
  running: { status: "working" },
  done: { status: "finished", label: messages.agentDone },
  failed: { status: "failed", label: messages.agentFailed },
} as const satisfies Record<
  IssueCommentAgentReply["status"],
  { status: StatusPanelStatus; label?: MessageDescriptor }
>;

function AgentRow({ status: replyStatus }: { status: IssueCommentAgentReply["status"] }) {
  const intl = useIntl();
  const row = AGENT_REPLY_ROW[replyStatus];
  return (
    <StatusPanelRow
      status={row.status}
      // While it works, the text beside it says so.
      statusLabel={"label" in row ? intl.formatMessage(row.label) : undefined}
      label={<FormattedMessage {...messages.agent} />}
      detail={
        row.status === "working" ? (
          <FormattedMessage {...issueAgentReplyMessages.findingContext} />
        ) : null
      }
    >
      <StatusPanelItem media={<UnicornIcon />}>{AGENT_DISPLAY_NAME}</StatusPanelItem>
    </StatusPanelRow>
  );
}

function isClosed(status: string) {
  return status === "resolved" || status === "wont_fix";
}

function StatusControl({
  status,
  disabled,
  onChange,
}: {
  status: string;
  disabled: boolean;
  onChange: (status: string) => void;
}) {
  const intl = useIntl();
  const items = issueStatusValues.map((value) => ({ value, label: issueStatusLabel(intl, value) }));
  return (
    <Select
      value={status}
      items={items}
      onValueChange={(value) => {
        if (value) onChange(value);
      }}
      disabled={disabled}
    >
      <SelectTrigger
        aria-label={intl.formatMessage(issueDetailPanelMessages.fieldStatus)}
        className={issuePropertyControlClassName}
      >
        <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
          <IssueStatusIcon status={status} className="size-3.5" />
          <Text tagName="span" lineClamp={1} size="inherit">
            {issueStatusLabel(intl, status)}
          </Text>
        </Row>
      </SelectTrigger>
      <SelectContent className="min-w-44">
        {items.map((item) => (
          <SelectItem
            key={item.value}
            value={item.value}
            label={item.label}
            className="rounded-lg px-2 py-1.5 focus:bg-muted! focus:text-foreground! data-highlighted:bg-muted! data-highlighted:text-foreground!"
          >
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              <IssueStatusIcon status={item.value} className="size-3.5" />
              {item.label}
            </Row>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function PanelLink({
  href,
  newTab,
  children,
}: {
  href: string;
  newTab: boolean;
  children: ReactNode;
}) {
  return (
    <a
      href={href}
      {...(newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}
      className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
    >
      {children}
      {newTab ? <ArrowUpRightIcon aria-hidden className="size-3 rtl:-scale-x-100" /> : null}
    </a>
  );
}

function RelationshipsRow({
  organizationSlug,
  relationships,
}: {
  organizationSlug: string;
  relationships: readonly IssueRelationship[];
}) {
  const intl = useIntl();
  const scope = useIssueDetailLinkScope();
  if (relationships.length === 0) return null;

  // Only an open query that blocks this one needs someone, so only those are listed.
  const blockers = relationships.filter(
    ({ presentedKind, otherIssue }) =>
      presentedKind === "blocked_by" && !isClosed(otherIssue.status),
  );
  const blocked = blockers.length > 0;
  return (
    <StatusPanelRow
      status={blocked ? "waiting" : "finished"}
      statusLabel={intl.formatMessage(blocked ? messages.statusWaiting : messages.statusReady)}
      label={<FormattedMessage {...messages.relationships} />}
      detail={
        blocked ? (
          <FormattedMessage {...messages.blockedBy} values={{ count: blockers.length }} />
        ) : (
          intl.formatNumber(relationships.length)
        )
      }
    >
      {blocked
        ? blockers.map(({ id, otherIssue }) => (
            <StatusPanelItem key={id} media={<IssueStatusIcon status={otherIssue.status} />}>
              <Link
                href={buildIssueDetailHref({
                  organizationSlug,
                  projectId: otherIssue.projectId,
                  issueId: otherIssue.issueId,
                  scope,
                })}
                className="hover:underline"
              >
                {otherIssue.title}
              </Link>
            </StatusPanelItem>
          ))
        : null}
    </StatusPanelRow>
  );
}

/**
 * Where a query stands: its status, who has it, and what it is linked to. The rest of its fields
 * are properties, under this panel.
 */
export function IssueStatusPanel({
  organizationSlug,
  issue,
  contentEditorHref,
  externalLink,
  relationships,
  agentReply,
  members,
  membersLoading,
  canEdit,
  disabled,
  onChange,
}: {
  organizationSlug: string;
  issue: GoSvcIssueSheetIssue;
  /** Where the string opens in the Content Editor, once the query has a file and a locale. */
  contentEditorHref: string | null;
  externalLink: { href: string; label: string } | null;
  relationships: readonly IssueRelationship[];
  /** The agent's reply in the comments, when someone asked for one. */
  agentReply: IssueCommentAgentReply | null;
  members: AssignableIssueMember[];
  membersLoading: boolean;
  canEdit: boolean;
  disabled: boolean;
  onChange: (changes: { status: string } | { assigneeUserId: string | null }) => void;
}) {
  const intl = useIntl();
  const closed = isClosed(issue.status);
  // The editor opens a file in one locale, so a query about a whole file can go there too.
  const stringLabel =
    issue.key ??
    (issue.translationKeyId || issue.segmentId
      ? intl.formatMessage(messages.stringLinked)
      : contentEditorHref
        ? issue.sourcePath?.split("/").at(-1)
        : null);
  const unassigned = !issue.assigneeUserId && !issue.assignee;

  return (
    <StatusPanel aria-label={intl.formatMessage(messages.panel)}>
      <StatusPanelGroup title={intl.formatMessage(issueDetailPanelMessages.fieldStatus)}>
        {canEdit ? (
          <StatusPanelControl>
            <StatusControl
              status={issue.status}
              disabled={disabled}
              onChange={(status) => onChange({ status })}
            />
          </StatusPanelControl>
        ) : (
          <StatusPanelRow
            icon={<IssueStatusIcon status={issue.status} />}
            label={issueStatusLabel(intl, issue.status)}
          />
        )}
      </StatusPanelGroup>

      <StatusPanelGroup title={intl.formatMessage(messages.people)}>
        <StatusPanelRow
          status={closed ? "finished" : "waiting"}
          statusLabel={intl.formatMessage(
            closed
              ? messages.assigneeDone
              : unassigned
                ? messages.assigneeNone
                : messages.assigneeWaiting,
          )}
          label={<FormattedMessage {...issueDetailPanelMessages.fieldAssignee} />}
        >
          {canEdit ? (
            <StatusPanelControl>
              <IssueAssigneePicker
                value={issue.assigneeUserId}
                currentLabel={issue.assignee}
                members={members}
                isLoading={membersLoading}
                disabled={disabled}
                size="ghost"
                // The picker's own negative margins would shift it past the icons above it.
                triggerClassName={cn(issuePropertyControlClassName, "ms-0 my-0")}
                onChange={(assigneeUserId) => onChange({ assigneeUserId })}
              />
            </StatusPanelControl>
          ) : (
            <StatusPanelItem>
              {issue.assignee ?? intl.formatMessage(issueDetailPanelMessages.assigneeUnassigned)}
            </StatusPanelItem>
          )}
        </StatusPanelRow>
        {agentReply ? <AgentRow status={agentReply.status} /> : null}
      </StatusPanelGroup>

      <StatusPanelGroup title={intl.formatMessage(messages.links)}>
        {stringLabel ? (
          <StatusPanelRow
            icon={<TranslateIcon aria-hidden className="text-subtle-foreground" />}
            label={stringLabel}
            detail={
              contentEditorHref ? (
                <PanelLink href={contentEditorHref} newTab>
                  <FormattedMessage {...messages.openInEditor} />
                </PanelLink>
              ) : null
            }
          />
        ) : (
          <StatusPanelRow status="waiting" label={<FormattedMessage {...messages.notLinked} />} />
        )}
        {externalLink ? (
          <StatusPanelRow
            icon={<LinkSimpleIcon aria-hidden className="text-subtle-foreground" />}
            label={
              <PanelLink href={externalLink.href} newTab={isExternalHttpUrl(externalLink.href)}>
                {externalLink.label}
              </PanelLink>
            }
          />
        ) : null}
        <RelationshipsRow organizationSlug={organizationSlug} relationships={relationships} />
      </StatusPanelGroup>
    </StatusPanel>
  );
}
