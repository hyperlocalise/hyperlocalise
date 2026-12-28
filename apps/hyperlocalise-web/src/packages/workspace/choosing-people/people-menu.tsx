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
import { PropertyMenu } from "@/components/ui/property-menu";

import { choosingPeopleMessages as messages } from "./choosing-people.messages";
import { peopleGroups } from "./people-options";
import type { PersonChoice } from "./person-choice";

/** What can take the place of people, such as the agent. */
export type PeopleMenuAgent = {
  id: string;
  name: string;
  description?: string;
  icon: ReactNode;
};

/** Pick people, each with their languages and how much they have to do. The list stays open for more. */
export function PeopleMenu({
  name,
  placeholder,
  people,
  agent,
  locales,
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
  people: readonly PersonChoice[];
  agent?: PeopleMenuAgent | null;
  /** The languages of the work. */
  locales?: readonly string[];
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
  const isAgentChosen = agent ? value.includes(agent.id) : false;
  const chosen = people.filter(({ id }) => value.includes(id));
  const first = chosen[0];
  const names = [
    ...(agent && isAgentChosen ? [agent.name] : []),
    ...chosen.map((person) => person.name),
  ];
  const toggle = (id: string) =>
    onValueChange(value.includes(id) ? value.filter((other) => other !== id) : [...value, id]);
  return (
    <PropertyMenu
      multiple
      name={name}
      width="xl"
      icon={
        agent && isAgentChosen ? (
          agent.icon
        ) : first ? (
          <PersonAvatar
            name={first.name}
            userId={first.userId}
            avatarUrl={first.avatarUrl}
            size="xs"
          />
        ) : (
          <MembersIcon />
        )
      }
      empty={names.length === 0}
      value={names.length > 0 ? <NameSummary names={names} /> : placeholder}
      searchPlaceholder={intl.formatMessage(messages.search)}
      onSelectAll={onSelectAll}
      onClear={names.length > 0 ? () => onValueChange([]) : undefined}
      emptyMessage={emptyMessage}
      error={error}
      loading={loading}
      disabled={disabled}
      groups={[
        {
          id: "agent",
          options: agent
            ? [
                {
                  value: agent.id,
                  label: agent.name,
                  description: agent.description,
                  icon: agent.icon,
                  checked: isAgentChosen,
                  onSelect: () => toggle(agent.id),
                },
              ]
            : [],
        },
        ...peopleGroups(intl, {
          people,
          locales,
          isChecked: (id) => value.includes(id),
          onSelect: toggle,
        }),
      ]}
    />
  );
}
