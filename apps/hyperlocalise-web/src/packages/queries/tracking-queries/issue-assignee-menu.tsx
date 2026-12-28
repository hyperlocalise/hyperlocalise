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
import { UserCircleDashedIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { PropertyMenu } from "@/components/ui/property-menu";
import type { TeamChoice } from "@/packages/workspace/choosing-people/person-choice";

import { issueAssigneeMenuMessages as messages } from "./issue-assignee-menu.messages";
import {
  AssigneeAvatar,
  assigneeGroups,
  memberPrimaryLabel,
  type AssignableIssueMember,
} from "./issue-assignee-options";
import { issueAssigneePickerMessages as pickerMessages } from "./issue-assignee-picker.messages";

/** Who has a query or a job, as a field of a side panel: people, the agent and vendor teams. */
export function IssueAssigneeMenu({
  value,
  currentLabel,
  currentIcon,
  members,
  locales,
  isLoading = false,
  disabled = false,
  unassignedLabel,
  shortcut,
  hint,
  onChange,
  onAskAgent,
  teams = [],
  selectedTeamId = null,
  onSelectTeam,
  open,
  onOpenChange,
}: {
  value: string | null;
  /** The name to show while `value` is not one of `members`. */
  currentLabel?: string | null;
  currentIcon?: ReactNode;
  members: readonly AssignableIssueMember[];
  /** The languages of the query or job. */
  locales?: readonly string[];
  isLoading?: boolean;
  disabled?: boolean;
  /** Replaces "No assignee" and "Assign". */
  unassignedLabel?: string;
  shortcut?: string;
  hint?: ReactNode;
  onChange: (userId: string | null) => void;
  /** Lists the agent, which finds context and does not become the assignee. */
  onAskAgent?: () => void;
  teams?: readonly TeamChoice[];
  selectedTeamId?: string | null;
  onSelectTeam?: (teamId: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const intl = useIntl();
  const selected = members.find(({ userId }) => userId === value);
  const team = value === null ? teams.find(({ id }) => id === selectedTeamId) : undefined;
  // Someone who has left the list still has a name, or a team whose name is not loaded yet.
  const label = selected
    ? memberPrimaryLabel(selected)
    : (team?.name ?? (value !== null ? currentLabel : null));

  return (
    <PropertyMenu
      name={intl.formatMessage(pickerMessages.triggerAria)}
      value={label ?? unassignedLabel ?? intl.formatMessage(messages.assign)}
      empty={!label}
      icon={
        selected ? (
          <AssigneeAvatar
            label={memberPrimaryLabel(selected)}
            avatarUrl={selected.avatarUrl}
            seed={selected.userId}
          />
        ) : team ? (
          <AssigneeAvatar label={team.name} seed={team.id} />
        ) : label ? (
          (currentIcon ?? <AssigneeAvatar label={label} seed={value ?? label} />)
        ) : (
          <UserCircleDashedIcon className="size-4" />
        )
      }
      searchPlaceholder={intl.formatMessage(messages.search)}
      shortcut={shortcut}
      hint={hint}
      groups={assigneeGroups(intl, {
        members,
        locales,
        noAssignee: unassignedLabel ?? intl.formatMessage(messages.noAssignee),
        chosen: { userId: value, teamId: team || value !== null ? selectedTeamId : null },
        onChange,
        onAskAgent,
        teams,
        onSelectTeam,
      })}
      width="xl"
      firstNumber={0}
      loading={isLoading}
      disabled={disabled}
      open={open}
      onOpenChange={onOpenChange}
    />
  );
}
