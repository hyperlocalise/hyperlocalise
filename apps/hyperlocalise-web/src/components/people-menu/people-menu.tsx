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
import type { ReactNode } from "react";
import { useIntl } from "react-intl";

import { MembersIcon } from "@/components/ui/app-icons";
import { NameSummary } from "@/components/ui/name-summary";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PropertyMenu, type PropertyMenuOption } from "@/components/ui/property-menu";

import { peopleMenuMessages as messages } from "./people-menu.messages";

export type PeopleMenuChoice = {
  /** What the field holds. */
  id: string;
  name: string;
  /** A second line, such as an email address. */
  description?: string;
  /** Below both, such as a badge that says they are away. */
  note?: ReactNode;
  /** Gives the person the same color as everywhere else. */
  userId?: string | null;
  avatarUrl?: string | null;
  /** Instead of a person's avatar: the agent's picture, or the icon of a team. */
  icon?: ReactNode;
};

function choiceIcon({ name, userId, avatarUrl, icon }: PeopleMenuChoice) {
  return icon ?? <PersonAvatar name={name} userId={userId} avatarUrl={avatarUrl} size="xs" />;
}

/** Pick people by name or email, each with their avatar. The list stays open for more. */
export function PeopleMenu({
  name,
  placeholder,
  choices,
  value,
  onValueChange,
  onSelectAll,
  emptyMessage,
  error,
  loading,
  disabled,
}: {
  /** What the people are for, such as "Assignees". */
  name: string;
  /** Says what to do while nobody is chosen, such as "Assign people". */
  placeholder: string;
  /** People, and what can take their place, such as the agent. */
  choices: readonly PeopleMenuChoice[];
  value: readonly string[];
  onValueChange: (ids: string[]) => void;
  /** Adds a row that chooses everyone. */
  onSelectAll?: () => void;
  /** Says why there is nobody to choose. */
  emptyMessage?: string;
  /** Why people are missing from the list. */
  error?: string | null;
  loading?: boolean;
  disabled?: boolean;
}) {
  const intl = useIntl();
  const chosen = choices.filter(({ id }) => value.includes(id));
  return (
    <PropertyMenu
      multiple
      name={name}
      icon={chosen.length > 0 ? choiceIcon(chosen[0]!) : <MembersIcon />}
      empty={chosen.length === 0}
      value={
        chosen.length > 0 ? (
          <NameSummary names={chosen.map((choice) => choice.name)} />
        ) : (
          placeholder
        )
      }
      searchPlaceholder={intl.formatMessage(messages.search)}
      onSelectAll={onSelectAll}
      onClear={chosen.length > 0 ? () => onValueChange([]) : undefined}
      emptyMessage={emptyMessage}
      error={error}
      loading={loading}
      disabled={disabled}
      groups={[
        {
          id: "people",
          options: choices.map((choice): PropertyMenuOption => {
            const checked = value.includes(choice.id);
            return {
              value: choice.id,
              label: choice.name,
              description: choice.description,
              note: choice.note,
              keywords: choice.description ? [choice.description] : undefined,
              icon: choiceIcon(choice),
              checked,
              onSelect: () =>
                onValueChange(
                  checked ? value.filter((id) => id !== choice.id) : [...value, choice.id],
                ),
            };
          }),
        },
      ]}
    />
  );
}
