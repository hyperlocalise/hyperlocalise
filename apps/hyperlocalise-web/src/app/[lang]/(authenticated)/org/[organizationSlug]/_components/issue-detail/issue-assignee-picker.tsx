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
import { useMemo, useState } from "react";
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
import { cn } from "@/lib/primitives/cn";

import { issueAssigneePickerMessages as messages } from "./issue-assignee-picker.messages";
import type { AssignableIssueMember } from "./use-assignable-issue-members";

const UNASSIGNED_VALUE = "__unassigned__";
const ASSIGN_TO_ME_VALUE = "__assign_to_me__";

const AVATAR_FALLBACK_COLORS = [
  "bg-category-1-solid text-category-1-foreground",
  "bg-category-2-solid text-category-2-foreground",
  "bg-category-3-solid text-category-3-foreground",
  "bg-category-4-solid text-category-4-foreground",
  "bg-category-5-solid text-category-5-foreground",
  "bg-category-6-solid text-category-6-foreground",
  "bg-category-7-solid text-category-7-foreground",
  "bg-category-8-solid text-category-8-foreground",
] as const;

function memberPrimaryLabel(member: Pick<AssignableIssueMember, "displayName" | "email">) {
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

function avatarFallbackClassName(seed: string) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return AVATAR_FALLBACK_COLORS[hash % AVATAR_FALLBACK_COLORS.length];
}

function AssigneeAvatar({
  label,
  avatarUrl,
  seed,
  className,
  fallbackClassName,
}: {
  label: string;
  avatarUrl?: string | null;
  seed: string;
  className?: string;
  fallbackClassName?: string;
}) {
  return (
    <Avatar size="sm" className={cn("size-5", className)}>
      {avatarUrl ? <AvatarImage src={avatarUrl} alt="" /> : null}
      <AvatarFallback
        className={cn(
          "text-2xs font-medium leading-none",
          avatarFallbackClassName(seed),
          fallbackClassName,
        )}
      >
        {initials(label) || "?"}
      </AvatarFallback>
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

export type IssueAssigneePickerProps = {
  value: string | null;
  onChange: (userId: string | null) => void;
  members: AssignableIssueMember[];
  currentLabel?: string | null;
  disabled?: boolean;
  isLoading?: boolean;
  className?: string;
  triggerClassName?: string;
  align?: "start" | "center" | "end";
  size?: "default" | "sm" | "ghost";
  /** Replaces "Unassigned" for the option that clears the person. */
  unassignedLabel?: string;
  /** Vendor teams a task can be given to instead of a person. */
  teams?: { id: string; name: string }[];
  /** The team the task is with, whether or not a person in it has it. */
  selectedTeamId?: string | null;
  onSelectTeam?: (teamId: string) => void;
};

export function IssueAssigneePicker({
  value,
  onChange,
  members,
  currentLabel,
  disabled = false,
  isLoading = false,
  className,
  triggerClassName,
  align = "start",
  size = "default",
  unassignedLabel,
  teams = [],
  selectedTeamId = null,
  onSelectTeam,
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
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant={size === "ghost" ? "ghost" : isCompact ? "ghost" : "outline"}
            size={isCompact ? "icon-sm" : size === "ghost" ? "default" : "default"}
            disabled={disabled || isLoading}
            aria-label={
              isCompact
                ? `${intl.formatMessage(messages.triggerAria)}: ${triggerLabel}`
                : intl.formatMessage(messages.triggerAria)
            }
            title={isCompact ? triggerLabel : undefined}
            className={cn(
              "justify-between gap-2 font-normal",
              // Negative margins line the label up with plain text in property lists.
              size === "ghost" && "-ms-2 -my-1.5 h-auto px-2 py-1.5 hover:bg-accent-muted",
              isCompact &&
                "size-8 shrink-0 justify-center rounded-md border-0 bg-transparent p-0 shadow-none hover:bg-accent-muted",
              triggerClassName,
            )}
          />
        }
      >
        {isCompact ? (
          triggerAvatar
        ) : (
          <>
            <span className={cn("flex min-w-0 flex-1 items-center gap-2 text-start", className)}>
              {triggerAvatar}
              <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                {triggerLabel}
              </Text>
            </span>
            <CaretDownIcon className="size-4 shrink-0 text-muted-foreground" />
          </>
        )}
      </PopoverTrigger>
      <PopoverContent align={align} width="lg" padding="0" sideOffset={4}>
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchPlaceholder)} />
          <CommandList>
            <CommandGroup>
              <CommandItem
                value={UNASSIGNED_VALUE}
                checked={value == null && !selectedTeam}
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
