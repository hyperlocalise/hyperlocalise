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
import { useState, type ReactNode } from "react";
import { UserCircleDashedIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import {
  PropertyMenu,
  type PropertyMenuGroup,
  type PropertyMenuOption,
} from "@/components/ui/property-menu";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { AGENT_DISPLAY_NAME } from "@/lib/projects/issue-sheet/issue-comment-agent";

import { issueAssigneeMenuMessages as messages } from "./issue-assignee-menu.messages";
import {
  AssigneeAvatar,
  memberPrimaryLabel,
} from "@/packages/queries/tracking-queries/issue-assignee-picker";
import { issueAssigneePickerMessages as pickerMessages } from "@/packages/queries/tracking-queries/issue-assignee-picker.messages";
import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";
import type { AssignableIssueMember } from "@/packages/queries/tracking-queries/issue-assignee-picker";

/** Who has a query or a job, as a field of a side panel: people, the agent and vendor teams. */
export function IssueAssigneeMenu({
  value,
  currentLabel,
  currentIcon,
  members,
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
  open: openProp,
  onOpenChange,
}: {
  value: string | null;
  /** The name to show while `value` is not one of `members`. */
  currentLabel?: string | null;
  currentIcon?: ReactNode;
  members: readonly AssignableIssueMember[];
  isLoading?: boolean;
  disabled?: boolean;
  /** Replaces "No assignee" and "Assign". */
  unassignedLabel?: string;
  shortcut?: string;
  hint?: ReactNode;
  onChange: (userId: string | null) => void;
  /** Lists the agent, which finds context and does not become the assignee. */
  onAskAgent?: () => void;
  teams?: readonly { id: string; name: string }[];
  selectedTeamId?: string | null;
  onSelectTeam?: (teamId: string) => void;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const intl = useIntl();
  const [ownOpen, setOwnOpen] = useState(false);
  const selected = members.find(({ userId }) => userId === value);
  const team = value === null ? teams.find(({ id }) => id === selectedTeamId) : undefined;
  const noAssignee = unassignedLabel ?? intl.formatMessage(messages.noAssignee);
  // Someone who has left the list still has a name, or a team whose name is not loaded yet.
  const label = selected
    ? memberPrimaryLabel(selected)
    : (team?.name ?? (value !== null ? currentLabel : null));

  const memberOption = (member: AssignableIssueMember): PropertyMenuOption => ({
    value: member.userId,
    label: memberPrimaryLabel(member),
    // Two people with one name are told apart by their address.
    description: members.some(
      (other) =>
        other.userId !== member.userId && memberPrimaryLabel(other) === memberPrimaryLabel(member),
    )
      ? member.email
      : undefined,
    note: <AvailabilityBadge periods={member.availability} />,
    keywords: [member.email],
    icon: (
      <AssigneeAvatar
        label={memberPrimaryLabel(member)}
        avatarUrl={member.avatarUrl}
        seed={member.userId}
      />
    ),
    checked: member.userId === value,
    onSelect: () => onChange(member.userId),
  });

  const groups: PropertyMenuGroup[] = [
    {
      id: "first",
      options: [
        {
          value: "__unassigned__",
          label: noAssignee,
          icon: <UserCircleDashedIcon className="size-5 text-subtle-foreground" />,
          checked: value === null && !team,
          onSelect: () => onChange(null),
        },
        ...members
          .filter(({ isCurrentUser }) => isCurrentUser)
          .map((member) => ({
            ...memberOption(member),
            keywords: [member.email, intl.formatMessage(pickerMessages.assignToMe)],
          })),
      ],
    },
    {
      id: "agents",
      heading: intl.formatMessage(messages.agents),
      options: onAskAgent
        ? [
            {
              value: "__agent__",
              label: AGENT_DISPLAY_NAME,
              icon: <UnicornIcon className="size-5" />,
              detail: intl.formatMessage(messages.agentFindsContext),
              onSelect: onAskAgent,
            },
          ]
        : [],
    },
    {
      id: "members",
      heading: intl.formatMessage(messages.teamMembers),
      options: members.filter(({ isCurrentUser }) => !isCurrentUser).map(memberOption),
    },
    {
      id: "teams",
      heading: intl.formatMessage(pickerMessages.vendorTeamsGroup),
      options: onSelectTeam
        ? teams.map(({ id, name }) => ({
            value: `team:${id}`,
            label: name,
            icon: <AssigneeAvatar label={name} seed={id} />,
            checked: selectedTeamId === id,
            onSelect: () => onSelectTeam(id),
          }))
        : [],
    },
  ];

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
      groups={groups}
      firstNumber={0}
      loading={isLoading}
      disabled={disabled}
      open={openProp ?? ownOpen}
      onOpenChange={onOpenChange ?? setOwnOpen}
    />
  );
}
