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
import { useMemo } from "react";
import { ListChecksIcon, UserCircleDashedIcon, UserIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { useIntl } from "react-intl";

import { WORKSPACE_ROLE_ICONS } from "@/components/role-icons/role-icons";
import {
  taskAssignmentModeOptions,
  taskAutoStrategyOptions,
} from "@/packages/jobs/completing-jobs/task-assignment-options";
import { taskAssignmentOptionsMessages } from "@/packages/jobs/completing-jobs/task-assignment-options.messages";
import {
  isTaskAudienceRole,
  TaskAudienceList,
  type TaskAudienceChoices,
  type TaskAudienceEntry,
} from "@/packages/jobs/completing-jobs/task-audience-list";
import { AvailabilityBadge } from "@/packages/workspace/sharing-availability/availability-badge";
import { OptionRow, OptionSelect } from "@/components/ui/option-row";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PropertyMenu } from "@/components/ui/property-menu";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  JobTemplateAssignmentDraft,
  JobTemplateAssignmentDraftError,
  JobTemplateAssignmentMode,
  JobTemplateAudienceDraftRow,
} from "@/lib/projects/job-templates/job-template-assignment-draft";

import { jobTemplateAssignmentFieldsMessages as messages } from "./job-template-assignment-fields.messages";

/** At most this many people and teams on one step, as the template schema allows. */
const MAX_AUDIENCE_ROWS = 20;

/** Who can do a job template step. */
export type JobTemplateAssigneeOptions = {
  /** People are active members, by WorkOS user id. */
  choices: TaskAudienceChoices;
  loading: boolean;
  failed: boolean;
};

const NO_CHOICES: TaskAudienceChoices = { people: [], teams: [] };

/** Active members and every team, vendor teams included, for job template step pickers. */
export function useJobTemplateAssigneeOptions(
  organizationSlug: string,
  enabled: boolean,
): JobTemplateAssigneeOptions {
  const { client, loading } = useGoSvcClient();
  const query = useQuery({
    queryKey: ["job-template-assignee-options", organizationSlug] as const,
    enabled: enabled && !loading,
    queryFn: async (): Promise<TaskAudienceChoices> => {
      const [members, teams] = await Promise.all([
        client.member.list(organizationSlug),
        client.team.list(organizationSlug),
      ]);
      return {
        people: members.members
          .filter((member) => member.status === "active")
          .map(({ workosUserId, userId, displayName, email, avatarUrl, availability }) => ({
            id: workosUserId,
            name: displayName || email,
            email: displayName ? email : undefined,
            userId,
            avatarUrl,
            availability,
          })),
        teams: teams.teams.map(({ id, name }) => ({ id, name })),
      };
    },
  });
  return useMemo(
    () => ({
      choices: query.data ?? NO_CHOICES,
      loading: query.isPending,
      failed: query.isError,
    }),
    [query.data, query.isPending, query.isError],
  );
}

export function assignmentDraftErrorMessage(error: JobTemplateAssignmentDraftError) {
  return error === "person_required" ? messages.personRequired : messages.audienceRequired;
}

const shownRoles = (row: JobTemplateAudienceDraftRow) =>
  (row.roles ?? []).filter(isTaskAudienceRole);

/** Roles that the list can't show stay on a row until someone changes its roles. */
function rowsFromEntries(
  entries: readonly TaskAudienceEntry[],
  rows: readonly JobTemplateAudienceDraftRow[],
): JobTemplateAudienceDraftRow[] {
  return entries.map(({ key, kind, id, roles }) => {
    const row = rows.find((other) => other.key === key);
    return row && shownRoles(row).join() === roles.join() ? row : { key, kind, id, roles };
  });
}

/**
 * Who does a job template step, as `OptionRow`s: one person, the first of some people and teams to
 * claim it, one of them picked automatically, nobody yet, or (in the template editor) whoever
 * applies says.
 */
export function JobTemplateAssignmentFields({
  value,
  onChange,
  options,
  modes,
  disabled,
  error,
  label,
}: {
  value: JobTemplateAssignmentDraft;
  onChange: (next: JobTemplateAssignmentDraft) => void;
  options: JobTemplateAssigneeOptions;
  modes: readonly JobTemplateAssignmentMode[];
  disabled?: boolean;
  error?: JobTemplateAssignmentDraftError;
  /** Names the row that says how the task is given out; "Who does it" when left out. */
  label?: string;
}) {
  const intl = useIntl();
  const modeOptions = {
    ...taskAssignmentModeOptions(intl),
    unassigned: {
      value: "unassigned",
      label: intl.formatMessage(messages.modeUnassigned),
      description: intl.formatMessage(messages.modeUnassignedHint),
      icon: <UserCircleDashedIcon aria-hidden className="size-4" />,
    },
    at_apply: {
      value: "at_apply",
      label: intl.formatMessage(messages.modeAtApply),
      description: intl.formatMessage(messages.modeAtApplyHint),
      icon: <ListChecksIcon aria-hidden className="size-4" />,
    },
  } as const;
  const strategies = taskAutoStrategyOptions(intl);
  const modeLabel = label ?? intl.formatMessage(messages.modeLabel);
  const personLabel = intl.formatMessage(messages.personLabel);
  const person = options.choices.people.find(({ id }) => id === value.workosUserId);
  const loadError = options.failed
    ? intl.formatMessage(taskAssignmentOptionsMessages.choicesFailed)
    : null;
  const errorText = error ? intl.formatMessage(assignmentDraftErrorMessage(error)) : null;
  const mode = modeOptions[value.mode];
  const update = (patch: Partial<JobTemplateAssignmentDraft>) => onChange({ ...value, ...patch });

  return (
    <>
      <OptionRow label={modeLabel} help={"description" in mode ? mode.description : null}>
        <OptionSelect<JobTemplateAssignmentMode>
          label={modeLabel}
          value={value.mode}
          options={modes.map((choice) => modeOptions[choice])}
          disabled={disabled}
          onValueChange={(next) => update({ mode: next })}
        />
      </OptionRow>

      {value.mode === "direct" ? (
        <OptionRow label={personLabel} error={errorText}>
          <PropertyMenu
            name={personLabel}
            showCaret
            icon={
              person ? (
                <PersonAvatar
                  name={person.name}
                  userId={person.userId}
                  avatarUrl={person.avatarUrl}
                  size="xs"
                />
              ) : (
                <UserIcon />
              )
            }
            empty={!person}
            value={
              person?.name ??
              (!value.workosUserId
                ? intl.formatMessage(messages.choosePerson)
                : options.loading || options.failed
                  ? "…"
                  : intl.formatMessage(messages.personLeft))
            }
            searchPlaceholder={intl.formatMessage(messages.searchPeople)}
            loading={options.loading}
            error={loadError}
            disabled={disabled}
            groups={[
              {
                id: "people",
                options: options.choices.people.map(
                  ({ id, name, email, userId, avatarUrl, availability }) => ({
                    value: id,
                    label: name,
                    description: email,
                    note: <AvailabilityBadge periods={availability} />,
                    keywords: email ? [email] : undefined,
                    icon: (
                      <PersonAvatar name={name} userId={userId} avatarUrl={avatarUrl} size="xs" />
                    ),
                    checked: id === value.workosUserId,
                    onSelect: () => update({ workosUserId: id }),
                  }),
                ),
              },
            ]}
          />
        </OptionRow>
      ) : null}

      {value.mode === "auto" ? (
        <OptionRow
          label={intl.formatMessage(taskAssignmentOptionsMessages.strategyLabel)}
          help={strategies.find((option) => option.value === value.strategy)?.description}
        >
          <OptionSelect
            label={intl.formatMessage(taskAssignmentOptionsMessages.strategyLabel)}
            value={value.strategy}
            options={strategies}
            disabled={disabled}
            onValueChange={(strategy) => update({ strategy })}
          />
        </OptionRow>
      ) : null}

      {value.mode === "claim" || value.mode === "auto" ? (
        <OptionRow
          label={intl.formatMessage(taskAssignmentOptionsMessages.assigneesLabel)}
          error={errorText}
        >
          <TaskAudienceList
            value={value.audience.map((row) => ({
              key: row.key,
              kind: row.kind,
              id: row.id,
              roles: shownRoles(row),
            }))}
            choices={options.choices}
            roleIcons={WORKSPACE_ROLE_ICONS}
            max={MAX_AUDIENCE_ROWS}
            loading={options.loading}
            error={loadError}
            disabled={disabled}
            onValueChange={(entries) =>
              update({ audience: rowsFromEntries(entries, value.audience) })
            }
          />
        </OptionRow>
      ) : null}
    </>
  );
}
