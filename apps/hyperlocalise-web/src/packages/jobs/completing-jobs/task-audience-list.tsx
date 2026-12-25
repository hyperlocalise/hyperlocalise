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
import { PropertyMenu, type PropertyMenuOption } from "@/components/ui/property-menu";

import type { AvailabilityPeriod } from "@/packages/workspace/sharing-availability/availability";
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
  people: readonly {
    /** What the entry holds. */
    id: string;
    name: string;
    email?: string;
    /** Gives the person the same color as everywhere else. */
    userId?: string;
    avatarUrl?: string | null;
    /** When they are away or have time, now or soon. */
    availability?: readonly AvailabilityPeriod[];
  }[];
  teams: readonly { id: string; name: string }[];
};

/** The people and teams who may do a task, each with the roles it is narrowed to, in an `OptionRow`. */
export function TaskAudienceList({
  value,
  choices,
  roleIcons,
  max,
  loading = false,
  error,
  disabled = false,
  onValueChange,
}: {
  value: readonly TaskAudienceEntry[];
  choices: TaskAudienceChoices;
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
    const isEntry = (entry: TaskAudienceEntry) => entry.kind === kind && entry.id === id;
    if (value.some(isEntry)) onValueChange(value.filter((entry) => !isEntry(entry)));
    else if (value.length < max) {
      onValueChange([...value, { key: crypto.randomUUID(), kind, id, roles: [] }]);
    }
  }

  const option = (
    kind: TaskAudienceEntry["kind"],
    choice: Pick<PropertyMenuOption, "label" | "description" | "note" | "icon"> & { id: string },
  ): PropertyMenuOption => ({
    value: `${kind}:${choice.id}`,
    label: choice.label,
    description: choice.description,
    note: choice.note,
    keywords: typeof choice.description === "string" ? [choice.description] : undefined,
    icon: choice.icon,
    checked: value.some((entry) => entry.kind === kind && entry.id === choice.id),
    onSelect: () => toggle(kind, choice.id),
  });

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
          groups={[
            {
              id: "people",
              heading: intl.formatMessage(messages.people),
              options: choices.people.map(({ id, name, email, userId, avatarUrl, availability }) =>
                option("user", {
                  id,
                  label: name,
                  description: email,
                  note: <AvailabilityBadge periods={availability} />,
                  icon: (
                    <PersonAvatar name={name} userId={userId} avatarUrl={avatarUrl} size="xs" />
                  ),
                }),
              ),
            },
            {
              id: "teams",
              heading: intl.formatMessage(messages.teams),
              options: choices.teams.map(({ id, name }) =>
                option("team", { id, label: name, icon: <TeamsIcon /> }),
              ),
            },
          ]}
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
