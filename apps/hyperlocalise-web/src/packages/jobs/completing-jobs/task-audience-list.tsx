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
import { PlusIcon, UserIcon, type Icon } from "@phosphor-icons/react";
import { useIntl, type MessageDescriptor } from "react-intl";

import { TeamsIcon } from "@/components/ui/app-icons";
import { Box } from "@/components/ui/layout/box";
import { OptionEntry, OptionMultiSelect } from "@/components/ui/option-row";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PropertyMenu } from "@/components/ui/property-menu";

import {
  peopleGroups,
  teamsGroup,
  withTeams,
} from "@/packages/workspace/choosing-people/people-options";
import type { PersonChoice, TeamChoice } from "@/packages/workspace/choosing-people/person-choice";
import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";

import { taskAudienceListMessages as messages } from "./task-audience-list.messages";

const ROLE_LABELS = {
  admin: messages.roleAdmin,
  localization_manager: messages.roleLocalizationManager,
  developer: messages.roleDeveloper,
  reviewer: messages.roleReviewer,
  translator: messages.roleTranslator,
} as const satisfies Record<string, MessageDescriptor>;

/** The workspace roles that a person or team on a task can be narrowed to. */
export type TaskAudienceRole = keyof typeof ROLE_LABELS;

const ROLES = Object.keys(ROLE_LABELS) as TaskAudienceRole[];

export function isTaskAudienceRole(value: string): value is TaskAudienceRole {
  return Object.hasOwn(ROLE_LABELS, value);
}

export type TaskAudienceEntry = {
  key: string;
  kind: "user" | "team";
  id: string;
  /** Empty for any role. */
  roles: TaskAudienceRole[];
};

export type TaskAudienceChoices = {
  people: readonly PersonChoice[];
  teams: readonly TeamChoice[];
};

/** The people and teams who may do a task, each with the roles it is narrowed to, in an `OptionRow`. */
export function TaskAudienceList({
  value,
  choices,
  locales,
  roleIcons,
  max,
  loading = false,
  error,
  disabled = false,
  onValueChange,
}: {
  value: readonly TaskAudienceEntry[];
  choices: TaskAudienceChoices;
  /** The languages of the task. */
  locales?: readonly string[];
  roleIcons: Record<TaskAudienceRole, Icon>;
  /** The most entries that a task takes. */
  max: number;
  loading?: boolean;
  /** Why people and teams are missing. */
  error?: string | null;
  disabled?: boolean;
  onValueChange: (value: TaskAudienceEntry[]) => void;
}) {
  const intl = useIntl();

  function toggle(kind: TaskAudienceEntry["kind"], id: string) {
    const isIt = (entry: TaskAudienceEntry) => entry.kind === kind && entry.id === id;
    if (value.some(isIt)) onValueChange(value.filter((entry) => !isIt(entry)));
    else if (value.length < max) {
      onValueChange([...value, { key: crypto.randomUUID(), kind, id, roles: [] }]);
    }
  }

  const isEntry = (kind: TaskAudienceEntry["kind"]) => (id: string) =>
    value.some((entry) => entry.kind === kind && entry.id === id);

  return (
    <Box width="full" display="grid">
      {value.map((entry) => (
        <TaskAudienceEntryRow
          key={entry.key}
          entry={entry}
          choices={choices}
          roleIcons={roleIcons}
          loading={loading || Boolean(error)}
          disabled={disabled}
          onRolesChange={(roles) =>
            onValueChange(
              value.map((other) => (other.key === entry.key ? { ...other, roles } : other)),
            )
          }
          onRemove={() => onValueChange(value.filter((other) => other.key !== entry.key))}
        />
      ))}
      <Box display="flex">
        <PropertyMenu
          multiple
          name={intl.formatMessage(messages.name)}
          value={intl.formatMessage(messages.add)}
          icon={<PlusIcon />}
          empty
          searchPlaceholder={intl.formatMessage(messages.search)}
          emptyMessage={intl.formatMessage(messages.nobody)}
          loading={loading}
          error={error}
          disabled={disabled}
          width="xl"
          groups={withTeams(
            peopleGroups(intl, {
              people: choices.people,
              locales,
              isChecked: isEntry("user"),
              onSelect: (id) => toggle("user", id),
            }),
            teamsGroup(intl, {
              teams: choices.teams,
              locales,
              isChecked: isEntry("team"),
              onSelect: (id) => toggle("team", id),
            }),
          )}
        />
      </Box>
    </Box>
  );
}

function TaskAudienceEntryRow({
  entry,
  choices,
  roleIcons,
  loading,
  disabled,
  onRolesChange,
  onRemove,
}: {
  entry: TaskAudienceEntry;
  choices: TaskAudienceChoices;
  roleIcons: Record<TaskAudienceRole, Icon>;
  loading: boolean;
  disabled: boolean;
  onRolesChange: (roles: TaskAudienceRole[]) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const person =
    entry.kind === "user" ? choices.people.find(({ id }) => id === entry.id) : undefined;
  const team = entry.kind === "team" ? choices.teams.find(({ id }) => id === entry.id) : undefined;
  const known = person ?? team;
  const name = known
    ? known.name
    : loading
      ? "…"
      : intl.formatMessage(entry.kind === "user" ? messages.personLeft : messages.teamDeleted);
  const RoleIcon = entry.roles[0] ? roleIcons[entry.roles[0]] : null;

  return (
    <OptionEntry
      icon={
        person ? (
          <PersonAvatar
            name={person.name}
            userId={person.userId}
            avatarUrl={person.avatarUrl}
            size="xs"
          />
        ) : entry.kind === "team" ? (
          <TeamsIcon />
        ) : (
          <UserIcon />
        )
      }
      name={name}
      muted={!known}
      removeLabel={intl.formatMessage(messages.remove, { name })}
      disabled={disabled}
      onRemove={onRemove}
    >
      <AvailabilityBadge periods={person?.availability} />
      <OptionMultiSelect
        label={intl.formatMessage(messages.roles, { name })}
        value={new Set(entry.roles)}
        empty={intl.formatMessage(messages.anyRole)}
        icon={RoleIcon ? <RoleIcon /> : <UserIcon />}
        disabled={disabled}
        options={ROLES.map((role) => {
          const OptionIcon = roleIcons[role];
          return {
            value: role,
            label: intl.formatMessage(ROLE_LABELS[role]),
            icon: <OptionIcon />,
          };
        })}
        onValueChange={(roles) => onRolesChange(ROLES.filter((role) => roles.has(role)))}
      />
    </OptionEntry>
  );
}
