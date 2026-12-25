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
import { useMemo, useState, type ReactElement } from "react";
import { FormattedMessage, useIntl } from "react-intl";
import { CaretDownIcon, UserIcon } from "@phosphor-icons/react";

import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import type { AvailabilityPeriod } from "@/packages/workspace/sharing-availability/availability";

import { issueAssigneePickerMessages as messages } from "./issue-assignee-picker.messages";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

/** Someone a query or a task can be given to. */
export type AssignableIssueMember = {
  userId: string;
  workosUserId: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  displayName: string;
  avatarUrl: string | null;
  isCurrentUser: boolean;
  /** When they are away or have time, now or soon. Only lists for giving out jobs have it. */
  availability?: readonly AvailabilityPeriod[];
};

const UNASSIGNED_VALUE = "__unassigned__";
const ASSIGN_TO_ME_VALUE = "__assign_to_me__";

export function memberPrimaryLabel(member: Pick<AssignableIssueMember, "displayName" | "email">) {
  const name = member.displayName.trim();
  return name.length > 0 ? name : member.email;
}

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function AssigneeAvatar({
  label,
  avatarUrl,
  seed,
}: {
  label: string;
  avatarUrl?: string | null;
  seed: string;
}) {
  return (
    <Avatar size="xs" aria-hidden>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback identity={seed}>{initials(label) || "?"}</AvatarFallback>
    </Avatar>
  );
}

function UnassignedAvatar({ className }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-dashed border-muted-foreground/50 text-muted-foreground",
        className,
      )}
      aria-hidden
    >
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

export type IssueAssigneePickerProps = {
  value: string | null;
  onChange: (userId: string | null) => void;
  members: AssignableIssueMember[];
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
  teams?: { id: string; name: string }[];
  /** The team the task is with, whether or not a person in it has it. */
  selectedTeamId?: string | null;
  onSelectTeam?: (teamId: string) => void;
  /** Replaces the button, for an action on several things at once, which has no current person. */
  trigger?: ReactElement;
};

export function IssueAssigneePicker({
  value,
  onChange,
  members,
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
  const [open, setOpen] = useState(false);
  const isCompact = size === "sm";

  const selectedMember = useMemo(
    () => members.find((member) => member.userId === value) ?? null,
    [members, value],
  );
  const currentUser = useMemo(
    () => members.find((member) => member.isCurrentUser) ?? null,
    [members],
  );

  const selectedTeam =
    value == null ? (teams.find((team) => team.id === selectedTeamId) ?? null) : null;
  const unassignedText = unassignedLabel ?? intl.formatMessage(messages.unassigned);
  const triggerLabel = selectedMember
    ? memberPrimaryLabel(selectedMember)
    : value
      ? (currentLabel ?? unassignedText)
      : (selectedTeam?.name ?? unassignedText);

  const triggerAvatar = selectedTeam ? (
    <AssigneeAvatar label={selectedTeam.name} seed={selectedTeam.id} />
  ) : value == null ? (
    <UnassignedAvatar />
  ) : (
    <AssigneeAvatar
      label={triggerLabel}
      avatarUrl={selectedMember?.avatarUrl}
      seed={selectedMember?.userId ?? value}
    />
  );

  return (
    <Popover open={open} onOpenChange={setOpen}>
      {trigger ? (
        <PopoverTrigger render={trigger} />
      ) : (
        <Tooltip disabled={!isCompact}>
          <TooltipTrigger
            render={
              <PopoverTrigger
                render={
                  <Button type="button" {...TRIGGER_LOOK[size]} disabled={disabled || isLoading} />
                }
              />
            }
          >
            <VisuallyHidden>
              <FormattedMessage {...messages.triggerAria} />: {isCompact ? triggerLabel : null}
            </VisuallyHidden>
            {isCompact ? (
              triggerAvatar
            ) : (
              <>
                <span className="flex min-w-0 flex-1 items-center gap-2 text-start">
                  {triggerAvatar}
                  <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                    {triggerLabel}
                  </Text>
                </span>
                <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
              </>
            )}
          </TooltipTrigger>
          <TooltipContent>{isCompact ? triggerLabel : undefined}</TooltipContent>
        </Tooltip>
      )}
      <PopoverContent align={align} width="lg" padding="0" sideOffset={4}>
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value={UNASSIGNED_VALUE}
                checked={value == null && !selectedTeam && !trigger}
                onSelect={() => {
                  onChange(null);
                  setOpen(false);
                }}
              >
                <UnassignedAvatar />
                {unassignedText}
              </CommandItem>
              {currentUser ? (
                <CommandItem
                  value={ASSIGN_TO_ME_VALUE}
                  keywords={[currentUser.displayName, currentUser.email]}
                  checked={value === currentUser.userId}
                  onSelect={() => {
                    onChange(currentUser.userId);
                    setOpen(false);
                  }}
                >
                  <AssigneeAvatar
                    label={memberPrimaryLabel(currentUser)}
                    avatarUrl={currentUser.avatarUrl}
                    seed={currentUser.userId}
                  />
                  <FormattedMessage {...messages.assignToMe} />
                </CommandItem>
              ) : null}
            </CommandGroup>
            <CommandSeparator />
            <CommandGroup heading={intl.formatMessage(messages.membersGroup)}>
              <CommandItems
                items={members}
                search={(member) => ({
                  label: memberPrimaryLabel(member),
                  keywords: [member.email],
                })}
              >
                {(member) => {
                  const primaryLabel = memberPrimaryLabel(member);
                  return (
                    <CommandItem
                      key={member.userId}
                      value={member.userId}
                      checked={value === member.userId}
                      onSelect={() => {
                        onChange(member.userId);
                        setOpen(false);
                      }}
                    >
                      <AssigneeAvatar
                        label={primaryLabel}
                        avatarUrl={member.avatarUrl}
                        seed={member.userId}
                      />
                      <Text
                        tagName="span"
                        minWidth="0"
                        flexSize="grow"
                        lineClamp={1}
                        size="inherit"
                      >
                        <Text tagName="span" display="block" lineClamp={1} size="inherit">
                          {primaryLabel}
                        </Text>
                        {primaryLabel !== member.email ? (
                          <Text
                            tagName="span"
                            display="block"
                            lineClamp={1}
                            size="xsmall"
                            tone="subtle"
                          >
                            {member.email}
                          </Text>
                        ) : null}
                      </Text>
                    </CommandItem>
                  );
                }}
              </CommandItems>
            </CommandGroup>
            {teams.length > 0 && onSelectTeam ? (
              <>
                <CommandSeparator />
                <CommandGroup heading={intl.formatMessage(messages.vendorTeamsGroup)}>
                  <CommandItems items={teams} search={(team) => ({ label: team.name })}>
                    {(team) => (
                      <CommandItem
                        key={team.id}
                        value={`team:${team.id}`}
                        checked={selectedTeamId === team.id}
                        onSelect={() => {
                          onSelectTeam(team.id);
                          setOpen(false);
                        }}
                      >
                        <AssigneeAvatar label={team.name} seed={team.id} />
                        <Text
                          tagName="span"
                          minWidth="0"
                          flexSize="grow"
                          lineClamp={1}
                          size="inherit"
                        >
                          {team.name}
                        </Text>
                      </CommandItem>
                    )}
                  </CommandItems>
                </CommandGroup>
              </>
            ) : null}
          </CommandList>
          <CommandEmpty>
            {isLoading ? (
              <FormattedMessage {...messages.loading} />
            ) : (
              <FormattedMessage {...messages.empty} />
            )}
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
