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
import { FileKindIcon } from "@/components/ui/file-kind-icon";
import { useState, type ReactElement, type ReactNode } from "react";
import { FlagIcon, LayoutIcon, TranslateIcon, UserIcon, XIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape, type MessageDescriptor } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Row } from "@/components/ui/layout/row";
import { Rows } from "@/components/ui/layout/rows";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { WithFailureNotice } from "@/components/ui/failure-notice";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import {
  StatusPanel,
  StatusPanelControl,
  StatusPanelGroup,
  StatusPanelRow,
  type StatusPanelStatus,
} from "@/components/ui/status-panel";
import { Text } from "@/components/ui/typography";
import { useIsPhone } from "@/components/ui/use-is-phone";
import { LanguageFlag } from "@/components/ui/language";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import { issueAgentReplyMessages } from "./commenting/issue-agent-reply-status.messages";
import { IssueAssigneeMenu } from "@/packages/queries/tracking-queries/issue-assignee-menu";
import { issueDetailPanelMessages } from "./issue-detail-panel.messages";
import { isHttpOrHttpsUrl } from "./linking/link-url";
import {
  issuePriorityValues,
  issueStatusLabel,
  issueStatusValues,
  issueTypeLabel,
  issueTypeValues,
  isForAllLanguages,
} from "@/packages/queries/tracking-queries/issue-labels";
import { issueLabelMessages } from "@/packages/queries/tracking-queries/issue-labels.messages";
import { IssueExternalLinkRow } from "./linking/issue-external-link-row";
import { buildIssueLocaleOptions } from "@/packages/queries/tracking-queries/issue-locale-picker";
import { IssuePanelLink } from "./issue-panel-link";
import { IssuePriorityIcon } from "@/packages/queries/tracking-queries/issue-priority-icon";
import type { IssueDetailIssue } from "./issue-detail";
import { IssueSourcePathPicker, type IssueSourceFiles } from "./linking/issue-source-path-picker";
import { IssueStatusIcon } from "@/packages/queries/tracking-queries/issue-status-icon";
import { issueStatusPanelMessages as messages } from "./issue-status-panel.messages";
import { IssueTypeDot } from "@/packages/queries/tracking-queries/issue-type-picker";
import type { AssignableIssueMember } from "@/packages/queries/tracking-queries/issue-assignee-options";
import type { IssueCommentAgentReply } from "./issue-feed";
import type { IssueCurrentAgentReply } from "./issue-feed";

const AGENT_REPLY_ROW = {
  queued: { status: "working" },
  running: { status: "working" },
  done: { status: "passed", label: messages.agentDone },
  failed: { status: "failed", label: messages.agentFailed },
} as const satisfies Record<
  IssueCommentAgentReply["status"],
  { status: StatusPanelStatus; label?: MessageDescriptor }
>;

const SHORTCUTS = { status: "s", priority: "p", assignee: "a" } as const;

type OpenMenu = "status" | "priority" | "assignee" | "type" | "locale";

/** The agent someone asked for context, until they need nothing more from it. */
function AgentRow({
  reply,
  asking,
  onAsk,
}: {
  reply: IssueCurrentAgentReply;
  asking: boolean;
  onAsk?: () => void;
}) {
  const intl = useIntl();
  const row = AGENT_REPLY_ROW[reply.status];
  return (
    <StatusPanelRow
      status={row.status}
      // While it works, the text beside it says so.
      statusLabel={"label" in row ? intl.formatMessage(row.label) : undefined}
      label={AGENT_DISPLAY_NAME}
      detail={
        row.status === "working" ? (
          <FormattedMessage {...issueAgentReplyMessages.findingContext} />
        ) : row.status === "failed" && onAsk ? (
          <Button type="button" variant="quiet" size="xs" pending={asking} onClick={onAsk}>
            <FormattedMessage {...issueAgentReplyMessages.tryAgain} />
          </Button>
        ) : (
          <FormattedMessage {...("label" in row ? row.label : messages.agentFailed)} />
        )
      }
    />
  );
}

function TimeInStatus({ status, since }: { status: string; since: string | null }) {
  const intl = useIntl();
  const [now] = useState(() => Date.now());
  return (
    <Rows spacing="1u">
      {since ? (
        <>
          <Text tagName="span" size="xsmall" weight="medium">
            <FormattedMessage {...messages.timeInStatus} />
          </Text>
          <Row spacing="3u" alignX="spaceBetween" alignY="center">
            <Row tagName="span" spacing="1u" alignY="center" width="auto">
              <IssueStatusIcon status={status} className="size-3.5" />
              <Text tagName="span" size="xsmall">
                {issueStatusLabel(intl, status)}
              </Text>
            </Row>
            <Text tagName="span" size="xsmall" tone="subtle">
              {formatTimeSince(intl, since, now)}
            </Text>
          </Row>
        </>
      ) : null}
      <ShortcutLine label={intl.formatMessage(messages.changeStatus)} keys={SHORTCUTS.status} />
    </Rows>
  );
}

function ShortcutLine({ label, keys }: { label: string; keys: string }) {
  return (
    <Row spacing="3u" alignX="spaceBetween" alignY="center">
      <Text tagName="span" size="xsmall">
        {label}
      </Text>
      <Shortcut keys={keys} />
    </Row>
  );
}

/** "3 min", "5 hr" or "2 days": the largest whole unit. */
export function formatTimeSince(intl: IntlShape, since: string, now: number) {
  const minutes = Math.max(0, Math.floor((now - Date.parse(since)) / 60_000));
  const [value, unit] =
    minutes < 60
      ? [minutes, "minute"]
      : minutes < 24 * 60
        ? [Math.floor(minutes / 60), "hour"]
        : [Math.floor(minutes / (24 * 60)), "day"];
  return intl.formatNumber(value, { style: "unit", unit, unitDisplay: "short" });
}

/** The fields of a query that the panel can change. */
type IssueFields = Pick<
  IssueDetailIssue,
  | "status"
  | "assigneeUserId"
  | "issueType"
  | "targetLocale"
  | "sourcePath"
  | "segmentId"
  | "translationKeyId"
  | "linkKind"
  | "linkLabel"
  | "linkUrl"
>;

export type IssueStatusPanelChanges = Partial<IssueFields>;

/**
 * A query's fields, each as an icon and a value that opens a list to change it, then what the
 * query is linked to. Fields a workspace made itself have names, so they go under this panel.
 */
export function IssueStatusPanel({
  issue,
  templateLabel,
  files,
  trackerRows,
  contentEditorHref,
  contentEditorLink,
  relationshipRows,
  statusSince = null,
  needsYou = false,
  markAt,
  priority,
  projectLocales = [],
  agentReply,
  askingAgent = false,
  onAskAgent,
  members,
  membersLoading,
  canEdit,
  disabled,
  shortcutsEnabled = true,
  onChange,
  onPriorityChange,
}: {
  issue: IssueFields & Pick<IssueDetailIssue, "assignee" | "key">;
  /** The template it was made from. */
  templateLabel?: string;
  files: IssueSourceFiles;
  /** Its issues in Linear, Jira and the like. */
  trackerRows?: ReactNode;
  /** Where the string opens in the Content Editor, once the query has a file and a locale. */
  contentEditorHref: string | null;
  /** The app's own link to `contentEditorHref`, so that the editor opens without a reload. */
  contentEditorLink?: ReactElement;
  /** The queries it is linked to: `IssueRelationshipRows`. */
  relationshipRows?: ReactNode;
  /** When it got its status. Null while that is not known. */
  statusSince?: string | null;
  /** The person who reads it has the query, and it is not closed. */
  needsYou?: boolean;
  /** The `markAt` of `useDoneMark`, with the key of the field that was saved. */
  markAt?: (field: string) => ReactNode;
  /** Left out where the project hides priorities. */
  priority?: string;
  projectLocales?: string[];
  /** The agent's reply in the comments, when someone asked for one. */
  agentReply: IssueCurrentAgentReply | null;
  askingAgent?: boolean;
  /** Asks the agent for context, or once more. Left out for someone who may not. */
  onAskAgent?: () => void;
  members: AssignableIssueMember[];
  membersLoading: boolean;
  canEdit: boolean;
  disabled: boolean;
  /** Off while the panel is out of sight. */
  shortcutsEnabled?: boolean;
  onChange: (changes: IssueStatusPanelChanges) => void;
  onPriorityChange?: (priority: string) => void;
}) {
  const intl = useIntl();
  const isPhone = useIsPhone();
  const [openMenu, setOpenMenu] = useState<OpenMenu | null>(null);
  const menu = (id: OpenMenu) => ({
    open: openMenu === id,
    onOpenChange: (open: boolean) => setOpenMenu(open ? id : null),
    disabled,
  });
  const shortcut = (id: keyof typeof SHORTCUTS, label: string) => ({
    id: `query-${id}`,
    label,
    keys: SHORTCUTS[id],
    run: (event: KeyboardEvent) => {
      // The letter would land in the search field that opens.
      event.preventDefault();
      setOpenMenu(id);
    },
  });
  const changeStatus = intl.formatMessage(messages.changeStatus);
  const changePriority = intl.formatMessage(messages.changePriority);
  const changeAssignee = intl.formatMessage(messages.changeAssignee);
  useShortcutGroup(
    canEdit && !disabled && shortcutsEnabled
      ? {
          id: "page",
          label: intl.formatMessage(shortcutsMessages.thisPage),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            shortcut("status", changeStatus),
            ...(priority === undefined ? [] : [shortcut("priority", changePriority)]),
            shortcut("assignee", changeAssignee),
          ],
        }
      : null,
  );

  const agentWorking = agentReply?.status === "queued" || agentReply?.status === "running";
  const noLocaleLabel = isForAllLanguages(issue)
    ? intl.formatMessage(issueLabelMessages.allLanguages)
    : null;
  const localeLabel = issue.targetLocale
    ? formatLocaleOptionLabel(intl, issue.targetLocale)
    : noLocaleLabel;
  const localeIcon = issue.targetLocale ? (
    <LanguageFlag locale={issue.targetLocale} />
  ) : (
    <TranslateIcon aria-hidden className="text-subtle-foreground" />
  );
  const needsYouLabel = needsYou ? (
    <Badge variant="secondary" size="sm">
      <FormattedMessage {...messages.needsYou} />
    </Badge>
  ) : null;
  const stringLinked = Boolean(issue.key || issue.translationKeyId || issue.segmentId);
  const externalLink =
    issue.linkUrl && issue.linkUrl !== contentEditorHref && isHttpOrHttpsUrl(issue.linkUrl)
      ? { url: issue.linkUrl, label: issue.linkLabel }
      : null;
  // The editor opens a file in one locale, so a query about a whole file can go there too. On a
  // phone it is the button at the bottom.
  const editorLink =
    contentEditorHref && !isPhone ? (
      <IssuePanelLink href={contentEditorHref} newTab={false} render={contentEditorLink}>
        <FormattedMessage {...messages.openInEditor} />
      </IssuePanelLink>
    ) : null;
  const linkRow = (
    <IssueExternalLinkRow
      link={externalLink}
      canEdit={canEdit}
      disabled={disabled}
      done={markAt?.("linkUrl")}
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

  return (
    <StatusPanel phoneLayout="pills" aria-label={intl.formatMessage(messages.panel)}>
      <StatusPanelGroup title={intl.formatMessage(issueDetailPanelMessages.properties)}>
        {canEdit ? (
          <>
            <StatusPanelControl detail={needsYouLabel}>
              <WithFailureNotice notice={null} done={markAt?.("status")}>
                <PropertyMenu
                  {...menu("status")}
                  name={intl.formatMessage(issueDetailPanelMessages.fieldStatus)}
                  value={issueStatusLabel(intl, issue.status)}
                  icon={<IssueStatusIcon status={issue.status} className="size-3.5" />}
                  searchPlaceholder={intl.formatMessage(messages.searchStatus)}
                  shortcut={SHORTCUTS.status}
                  hint={<TimeInStatus status={issue.status} since={statusSince} />}
                  groups={[
                    {
                      id: "statuses",
                      options: issueStatusValues.map((value) => ({
                        value,
                        label: issueStatusLabel(intl, value),
                        icon: <IssueStatusIcon status={value} className="size-3.5" />,
                        checked: value === issue.status,
                        onSelect: () => {
                          if (value !== issue.status) onChange({ status: value });
                        },
                      })),
                    },
                  ]}
                />
              </WithFailureNotice>
            </StatusPanelControl>
            {priority === undefined ? null : (
              <StatusPanelControl>
                <WithFailureNotice notice={null} done={markAt?.("priority")}>
                  <PropertyMenu
                    {...menu("priority")}
                    name={intl.formatMessage(issueDetailPanelMessages.fieldPriority)}
                    value={priority || intl.formatMessage(messages.setPriority)}
                    empty={!priority}
                    icon={
                      priority ? (
                        <IssuePriorityIcon priority={priority} size="sm" className="size-4" />
                      ) : (
                        <FlagIcon aria-hidden />
                      )
                    }
                    searchPlaceholder={intl.formatMessage(messages.searchPriority)}
                    shortcut={SHORTCUTS.priority}
                    hint={<ShortcutLine label={changePriority} keys={SHORTCUTS.priority} />}
                    groups={[
                      {
                        id: "priorities",
                        options: issuePriorityValues.map((value) => ({
                          value,
                          label: value,
                          icon: <IssuePriorityIcon priority={value} size="sm" />,
                          checked: value === priority,
                          onSelect: () => {
                            if (value !== priority) onPriorityChange?.(value);
                          },
                        })),
                      },
                    ]}
                  />
                </WithFailureNotice>
              </StatusPanelControl>
            )}
            <StatusPanelControl>
              <WithFailureNotice notice={null} done={markAt?.("assigneeUserId")}>
                <IssueAssigneeMenu
                  {...menu("assignee")}
                  value={issue.assigneeUserId ?? (issue.assignee ? "" : null)}
                  currentLabel={issue.assignee}
                  members={members}
                  locales={issue.targetLocale ? [issue.targetLocale] : undefined}
                  isLoading={membersLoading}
                  shortcut={SHORTCUTS.assignee}
                  hint={<ShortcutLine label={changeAssignee} keys={SHORTCUTS.assignee} />}
                  onAskAgent={agentWorking || askingAgent ? undefined : onAskAgent}
                  onChange={(assigneeUserId) => {
                    if (assigneeUserId !== issue.assigneeUserId) onChange({ assigneeUserId });
                  }}
                />
              </WithFailureNotice>
            </StatusPanelControl>
          </>
        ) : (
          <>
            <StatusPanelRow
              icon={<IssueStatusIcon status={issue.status} />}
              label={issueStatusLabel(intl, issue.status)}
              detail={needsYouLabel}
            />
            {priority ? (
              <StatusPanelRow
                icon={<IssuePriorityIcon priority={priority} size="sm" className="size-4" />}
                label={priority}
              />
            ) : null}
            <StatusPanelRow
              icon={<UserIcon aria-hidden className="text-subtle-foreground" />}
              label={
                issue.assignee ?? intl.formatMessage(issueDetailPanelMessages.assigneeUnassigned)
              }
            />
          </>
        )}
        {agentReply ? (
          <AgentRow reply={agentReply} asking={askingAgent} onAsk={onAskAgent} />
        ) : null}
        {canEdit ? (
          <>
            <StatusPanelControl>
              <WithFailureNotice notice={null} done={markAt?.("issueType")}>
                <PropertyMenu
                  {...menu("type")}
                  name={intl.formatMessage(issueDetailPanelMessages.fieldType)}
                  value={issueTypeLabel(intl, issue.issueType)}
                  icon={<IssueTypeDot type={issue.issueType} />}
                  searchPlaceholder={intl.formatMessage(messages.searchType)}
                  groups={[
                    {
                      id: "types",
                      options: issueTypeValues.map((value) => ({
                        value,
                        label: issueTypeLabel(intl, value),
                        icon: <IssueTypeDot type={value} />,
                        checked: value === issue.issueType,
                        onSelect: () => {
                          if (value !== issue.issueType) onChange({ issueType: value });
                        },
                      })),
                    },
                  ]}
                />
              </WithFailureNotice>
            </StatusPanelControl>
            <StatusPanelControl>
              <WithFailureNotice notice={null} done={markAt?.("targetLocale")}>
                <PropertyMenu
                  {...menu("locale")}
                  name={intl.formatMessage(issueDetailPanelMessages.fieldLocale)}
                  value={localeLabel ?? intl.formatMessage(messages.addLocale)}
                  empty={!localeLabel}
                  icon={localeIcon}
                  searchPlaceholder={intl.formatMessage(messages.searchLocale)}
                  firstNumber={0}
                  groups={[
                    {
                      id: "locales",
                      options: [
                        {
                          value: "__no_locale__",
                          label:
                            issue.key || issue.translationKeyId
                              ? intl.formatMessage(issueLabelMessages.allLanguages)
                              : intl.formatMessage(messages.noLocale),
                          checked: !issue.targetLocale,
                          onSelect: () => {
                            if (issue.targetLocale) onChange({ targetLocale: null });
                          },
                        },
                        ...buildIssueLocaleOptions(projectLocales, issue.targetLocale).map(
                          (value) => ({
                            value,
                            label: formatLocaleOptionLabel(intl, value),
                            checked: value === issue.targetLocale,
                            onSelect: () => {
                              if (value !== issue.targetLocale) onChange({ targetLocale: value });
                            },
                          }),
                        ),
                      ],
                    },
                  ]}
                />
              </WithFailureNotice>
            </StatusPanelControl>
          </>
        ) : (
          <>
            <StatusPanelRow
              icon={<IssueTypeDot type={issue.issueType} />}
              label={issueTypeLabel(intl, issue.issueType)}
            />
            {localeLabel ? <StatusPanelRow icon={localeIcon} label={localeLabel} /> : null}
          </>
        )}
        {templateLabel ? (
          <StatusPanelRow
            icon={<LayoutIcon aria-hidden className="text-subtle-foreground" />}
            label={
              <FormattedMessage {...messages.fromTemplate} values={{ template: templateLabel }} />
            }
          />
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
            <WithFailureNotice
              notice={null}
              done={markAt?.("sourcePath") ?? markAt?.("translationKeyId")}
            >
              <IssueSourcePathPicker
                files={files}
                value={issue.sourcePath}
                emptyValue={intl.formatMessage(messages.addFile)}
                disabled={disabled}
                onChange={(sourcePath) => {
                  if (sourcePath === issue.sourcePath) return;
                  // The string is one of the old file's.
                  onChange({ sourcePath, segmentId: null, translationKeyId: null });
                }}
              />
            </WithFailureNotice>
          </StatusPanelControl>
        ) : issue.sourcePath ? (
          <StatusPanelRow
            icon={<FileKindIcon path={issue.sourcePath} size="small" />}
            label={issue.sourcePath.split("/").at(-1)}
            detail={stringLinked ? null : editorLink}
          />
        ) : stringLinked ? null : (
          <StatusPanelRow status="waiting" label={<FormattedMessage {...messages.notLinked} />} />
        )}
        {linkRow}
        {trackerRows}
      </StatusPanelGroup>
      {relationshipRows ? (
        <StatusPanelGroup title={intl.formatMessage(messages.related)}>
          {relationshipRows}
        </StatusPanelGroup>
      ) : null}
    </StatusPanel>
  );
}
