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
import { FileIcon, TranslateIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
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
import { issueDetailPanelMessages } from "./issue-detail-panel.messages";
import {
  isClosedIssueStatus,
  isHttpOrHttpsUrl,
  issueStatusLabel,
  issueStatusValues,
} from "./issue-detail-utils";
import { IssueExternalLinkRow } from "./issue-external-link-row";
import { IssuePanelLink } from "./issue-panel-link";
import { issuePropertyControlClassName } from "./issue-property-control";
import { IssueSourcePathPicker } from "./issue-source-path-picker";
import { IssueStatusIcon } from "./issue-status-icon";
import { issueStatusPanelMessages as messages } from "./issue-status-panel.messages";
import type { AssignableIssueMember } from "./use-assignable-issue-members";
import type { IssueCommentAgentReply } from "./use-issue-comments";
import type { IssueCurrentAgentReply } from "./use-issue-feed";

const AGENT_REPLY_ROW = {
  queued: { status: "working" },
  running: { status: "working" },
  done: { status: "finished", label: messages.agentDone },
  failed: { status: "failed", label: messages.agentFailed },
} as const satisfies Record<
  IssueCommentAgentReply["status"],
  { status: StatusPanelStatus; label?: MessageDescriptor }
>;

const ASK_LABEL = {
  none: messages.askAgent,
  done: messages.askAgentAgain,
  failed: issueAgentReplyMessages.tryAgain,
} as const;

function AgentRow({
  reply,
  asking,
  onAsk,
}: {
  reply: IssueCurrentAgentReply | null;
  asking: boolean;
  /** Left out for someone who may not ask it. */
  onAsk?: () => void;
}) {
  const intl = useIntl();
  const row = reply ? AGENT_REPLY_ROW[reply.status] : { status: "waiting" as const };
  const working = row.status === "working";
  return (
    <StatusPanelRow
      status={row.status}
      // While it works, the text beside it says so.
      statusLabel={"label" in row ? intl.formatMessage(row.label) : undefined}
      label={<FormattedMessage {...messages.agent} />}
      detail={
        working ? (
          <FormattedMessage {...issueAgentReplyMessages.findingContext} />
        ) : onAsk ? (
          <Button type="button" variant="quiet" size="xs" pending={asking} onClick={onAsk}>
            <FormattedMessage
              {...ASK_LABEL[
                reply?.status === "done" || reply?.status === "failed" ? reply.status : "none"
              ]}
            />
          </Button>
        ) : null
      }
    >
      {reply ? (
        <StatusPanelItem media={<UnicornIcon />}>{AGENT_DISPLAY_NAME}</StatusPanelItem>
      ) : null}
    </StatusPanelRow>
  );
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
        variant="ghost"
        size="sm"
        width="full"
      >
        <Row tagName="span" spacing="1u" alignY="center" width="auto" minWidth="0">
          <IssueStatusIcon status={status} className="size-3.5" />
          <Text tagName="span" lineClamp={1} size="inherit">
            {issueStatusLabel(intl, status)}
          </Text>
        </Row>
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value} label={item.label}>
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

export type IssueStatusPanelChanges = Partial<
  Pick<
    GoSvcIssueSheetIssue,
    | "status"
    | "assigneeUserId"
    | "sourcePath"
    | "segmentId"
    | "translationKeyId"
    | "linkKind"
    | "linkLabel"
    | "linkUrl"
  >
>;

/**
 * Where a query stands: its status, who has it, and what it is linked to. Each row is also where
 * it is changed, so Properties, under this panel, holds only the other fields.
 */
export function IssueStatusPanel({
  organizationSlug,
  projectId,
  issue,
  contentEditorHref,
  relationshipRows,
  agentReply,
  askingAgent = false,
  onAskAgent,
  members,
  membersLoading,
  canEdit,
  disabled,
  onChange,
}: {
  organizationSlug: string;
  projectId: string;
  issue: GoSvcIssueSheetIssue;
  /** Where the string opens in the Content Editor, once the query has a file and a locale. */
  contentEditorHref: string | null;
  /** The queries it is linked to: `IssueRelationshipRows`. */
  relationshipRows?: ReactNode;
  /** The agent's reply in the comments, when someone asked for one. */
  agentReply: IssueCurrentAgentReply | null;
  askingAgent?: boolean;
  /** Asks the agent for context, or once more. Left out for someone who may not. */
  onAskAgent?: () => void;
  members: AssignableIssueMember[];
  membersLoading: boolean;
  canEdit: boolean;
  disabled: boolean;
  onChange: (changes: IssueStatusPanelChanges) => void;
}) {
  const intl = useIntl();
  const closed = isClosedIssueStatus(issue.status);
  const stringLinked = Boolean(issue.key || issue.translationKeyId || issue.segmentId);
  const externalLink =
    issue.linkUrl && issue.linkUrl !== contentEditorHref && isHttpOrHttpsUrl(issue.linkUrl)
      ? { url: issue.linkUrl, label: issue.linkLabel }
      : null;
  // The editor opens a file in one locale, so a query about a whole file can go there too.
  const editorLink = contentEditorHref ? (
    <IssuePanelLink href={contentEditorHref} newTab>
      <FormattedMessage {...messages.openInEditor} />
    </IssuePanelLink>
  ) : null;
  const linkRow = (
    <IssueExternalLinkRow
      link={externalLink}
      canEdit={canEdit}
      disabled={disabled}
      onChange={(link) =>
        onChange({
          linkUrl: link?.url ?? null,
          linkLabel: link?.label ?? null,
          // Other kinds say what the query itself was made from.
          ...(link && !issue.linkKind ? { linkKind: "url" } : {}),
          ...(!link && issue.linkKind === "url" ? { linkKind: null } : {}),
        })
      }
    />
  );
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
        {agentReply || onAskAgent ? (
          <AgentRow reply={agentReply} asking={askingAgent} onAsk={onAskAgent} />
        ) : null}
      </StatusPanelGroup>

      <StatusPanelGroup title={intl.formatMessage(messages.links)}>
        {stringLinked ? (
          <StatusPanelRow
            icon={<TranslateIcon aria-hidden className="text-subtle-foreground" />}
            label={issue.key ?? <FormattedMessage {...messages.stringLinked} />}
            detail={editorLink}
            action={
              canEdit && (issue.translationKeyId || issue.segmentId) ? (
                <Button
                  type="button"
                  variant="quiet"
                  size="icon-xs"
                  disabled={disabled}
                  aria-label={intl.formatMessage(issueDetailPanelMessages.unlinkString)}
                  onClick={() => onChange({ translationKeyId: null, segmentId: null })}
                >
                  <XIcon />
                </Button>
              ) : undefined
            }
          />
        ) : null}
        {canEdit ? (
          <StatusPanelControl detail={stringLinked ? null : editorLink}>
            <IssueSourcePathPicker
              organizationSlug={organizationSlug}
              projectId={projectId}
              value={issue.sourcePath}
              emptyValue={intl.formatMessage(messages.addFile)}
              disabled={disabled}
              triggerClassName={issuePropertyControlClassName}
              onChange={(sourcePath) => {
                if (sourcePath === issue.sourcePath) return;
                // The string is one of the old file's.
                onChange({ sourcePath, segmentId: null, translationKeyId: null });
              }}
            />
          </StatusPanelControl>
        ) : issue.sourcePath ? (
          <StatusPanelRow
            icon={<FileIcon aria-hidden className="text-subtle-foreground" />}
            label={issue.sourcePath.split("/").at(-1)}
            detail={stringLinked ? null : editorLink}
          />
        ) : stringLinked ? null : (
          <StatusPanelRow status="waiting" label={<FormattedMessage {...messages.notLinked} />} />
        )}
        {externalLink ? linkRow : null}
        {relationshipRows}
        {externalLink ? null : linkRow}
      </StatusPanelGroup>
    </StatusPanel>
  );
}
