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
import type { ComponentProps, ReactElement, ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { CaretDownIcon, UserIcon } from "@phosphor-icons/react";

import { Button } from "@/components/ui/button";
import { PropertyMenu } from "@/components/ui/property-menu";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { choosingPeopleMessages } from "@/packages/workspace/choosing-people/choosing-people.messages";
import type { TeamChoice } from "@/packages/workspace/choosing-people/person-choice";

import {
  AssigneeAvatar,
  assigneeGroups,
  memberPrimaryLabel,
  type AssignableIssueMember,
} from "./issue-assignee-options";
import { issueAssigneePickerMessages as messages } from "./issue-assignee-picker.messages";

function UnassignedAvatar() {
  return (
    <span
      className="inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground"
      aria-hidden
    >
      {/* oxlint-disable-next-line hyperlocalise/icon-size -- a mark inside a circle */}
      <UserIcon className="size-3" />
    </span>
  );
}

const TRIGGER_LOOK = {
  default: { variant: "field" },
  sm: { variant: "ghost", size: "icon-sm" },
  compact: { variant: "quiet", size: "compact", weight: "regular", width: "shrink" },
  row: { variant: "ghost", size: "sm", weight: "regular", width: "full", align: "start" },
} as const;

/** Shows who has it. Passes what the list gives its button on to it. */
function AssigneeButton({
  size,
  name,
  avatar,
  ...props
}: Omit<ComponentProps<typeof Button>, "size" | "name"> & {
  size: keyof typeof TRIGGER_LOOK;
  name: string;
  avatar: ReactNode;
}) {
  const showsPictureOnly = size === "sm";
  return (
    <Tooltip disabled={!showsPictureOnly}>
      <TooltipTrigger render={<Button type="button" {...TRIGGER_LOOK[size]} {...props} />}>
        <VisuallyHidden>
          <FormattedMessage {...messages.triggerAria} />: {showsPictureOnly ? name : null}
        </VisuallyHidden>
        {showsPictureOnly ? (
          avatar
        ) : (
          <>
            <span className="flex min-w-0 flex-1 items-center gap-2 text-start">
              {avatar}
              <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                {name}
              </Text>
            </span>
            <CaretDownIcon className="shrink-0 text-muted-foreground" />
          </>
        )}
      </TooltipTrigger>
      <TooltipContent>{showsPictureOnly ? name : undefined}</TooltipContent>
    </Tooltip>
  );
}

export type IssueAssigneePickerProps = {
  value: string | null;
  onChange: (userId: string | null) => void;
  members: readonly AssignableIssueMember[];
  /** The languages of the query or job. */
  locales?: readonly string[];
  currentLabel?: string | null;
  disabled?: boolean;
  isLoading?: boolean;
  align?: "start" | "center" | "end";
  /**
   * `sm` shows only the person's picture. `compact` is for a row of small pickers, and `row` for a
   * list of fields, where it fills the line.
   */
  size?: "default" | "sm" | "compact" | "row";
  /** Replaces "Unassigned" for the option that clears the person. */
  unassignedLabel?: string;
  /** Vendor teams a task can be given to instead of a person. */
  teams?: readonly TeamChoice[];
  /** The team the task is with, whether or not a person in it has it. */
  selectedTeamId?: string | null;
  onSelectTeam?: (teamId: string) => void;
  /** Replaces the button, for an action on several things at once, which has no current person. */
  trigger?: ReactElement;
};

/** Who has a query or a job, as a button in a table, a form or a bar for selected rows. */
export function IssueAssigneePicker({
  value,
  onChange,
  members,
  locales,
  currentLabel,
  disabled = false,
  isLoading = false,
  align = "start",
  size = "default",
  unassignedLabel,
  teams = [],
  selectedTeamId = null,
  onSelectTeam,
  trigger,
}: IssueAssigneePickerProps) {
  const intl = useIntl();
  const member = members.find(({ userId }) => userId === value);
  const team = value === null ? teams.find(({ id }) => id === selectedTeamId) : undefined;
  const noAssignee = unassignedLabel ?? intl.formatMessage(messages.unassigned);
  const name = member
    ? memberPrimaryLabel(member)
    : value !== null
      ? (currentLabel ?? noAssignee)
      : (team?.name ?? noAssignee);
  const avatar = team ? (
    <AssigneeAvatar label={team.name} seed={team.id} />
  ) : value === null ? (
    <UnassignedAvatar />
  ) : (
    <AssigneeAvatar label={name} avatarUrl={member?.avatarUrl} seed={value} />
  );

  return (
    <PropertyMenu
      name={intl.formatMessage(messages.triggerAria)}
      value={name}
      icon={avatar}
      empty={value === null && !team}
      trigger={
        trigger ?? (
          <AssigneeButton
            size={size}
            name={name}
            avatar={avatar}
            disabled={disabled || isLoading}
          />
        )
      }
      searchPlaceholder={intl.formatMessage(choosingPeopleMessages.search)}
      groups={assigneeGroups(intl, {
        members,
        locales,
        noAssignee,
        chosen: trigger
          ? undefined
          : { userId: value, teamId: team || value !== null ? selectedTeamId : null },
        onChange,
        teams,
        onSelectTeam,
      })}
      firstNumber={0}
      loading={isLoading}
      align={align}
      width="xl"
    />
  );
}
