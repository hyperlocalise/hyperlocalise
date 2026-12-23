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
import { useId } from "react";
import { PlusIcon, TrashIcon } from "@phosphor-icons/react";
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  newDraftKey,
  type JobTemplateAssignmentDraft,
  type JobTemplateAssignmentDraftError,
  type JobTemplateAssignmentMode,
  type JobTemplateAutoStrategy,
} from "@/lib/projects/job-templates/job-template-assignment-draft";

import { jobTemplateAssignmentFieldsMessages as messages } from "./job-template-assignment-fields.messages";

/** At most this many people and teams on one step, as the template schema allows. */
const MAX_AUDIENCE_ROWS = 20;

export type JobTemplateAssigneeOption = { id: string; label: string };

export type JobTemplateAssigneeOptions = {
  /** Active members, by WorkOS user id. */
  people: JobTemplateAssigneeOption[];
  teams: JobTemplateAssigneeOption[];
};

/** Active members and every team, vendor teams included, for job template step pickers. */
export function useJobTemplateAssigneeOptions(organizationSlug: string, enabled: boolean) {
  const { client, loading } = useGoSvcClient();
  return useQuery({
    queryKey: ["job-template-assignee-options", organizationSlug] as const,
    enabled: enabled && !loading,
    queryFn: async (): Promise<JobTemplateAssigneeOptions> => {
      const [members, teams] = await Promise.all([
        client.member.list(organizationSlug),
        client.team.list(organizationSlug),
      ]);
      return {
        people: members.members
          .filter((member) => member.status === "active")
          .map((member) => ({
            id: member.workosUserId,
            label: member.displayName || member.email,
          })),
        teams: teams.teams.map((team) => ({ id: team.id, label: team.name })),
      };
    },
  });
}

const MODE_LABELS: Record<JobTemplateAssignmentMode, MessageDescriptor> = {
  direct: messages.modeDirect,
  claim: messages.modeClaim,
  auto: messages.modeAuto,
  unassigned: messages.modeUnassigned,
  at_apply: messages.modeAtApply,
};

const STRATEGIES: { value: JobTemplateAutoStrategy; label: MessageDescriptor }[] = [
  { value: "least_busy", label: messages.strategyLeastBusy },
  { value: "round_robin", label: messages.strategyRoundRobin },
  { value: "first", label: messages.strategyFirst },
];

export function assignmentDraftErrorMessage(error: JobTemplateAssignmentDraftError) {
  return error === "person_required" ? messages.personRequired : messages.audienceRequired;
}

/**
 * Who does a job template step: one person, the first of some people and teams to claim it, one
 * of them picked automatically, nobody yet, or (in the template editor) whoever applies says.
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
  /** Accessible name of the mode select; defaults to "Who does it". */
  label?: string;
}) {
  const intl = useIntl();
  const ids = { mode: useId(), person: useId(), strategy: useId() };
  const modeItems = modes.map((mode) => ({
    value: mode,
    label: intl.formatMessage(MODE_LABELS[mode]),
  }));
  const update = (patch: Partial<JobTemplateAssignmentDraft>) => onChange({ ...value, ...patch });
  const updateRow = (key: string, patch: Partial<JobTemplateAssignmentDraft["audience"][number]>) =>
    update({
      audience: value.audience.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    });
  const knownPerson = options.people.some((person) => person.id === value.workosUserId);

  return (
    <Box display="grid" spacing="1.5u">
      <Box display="grid" spacing="0.75u">
        <Label htmlFor={ids.mode}>{label ?? intl.formatMessage(messages.modeLabel)}</Label>
        <Select
          value={value.mode}
          items={modeItems}
          disabled={disabled}
          onValueChange={(mode) => {
            const next = modes.find((entry) => entry === mode);
            if (!next) return;
            update({
              mode: next,
              // Claim and auto start with one empty row to fill in.
              audience:
                (next === "claim" || next === "auto") && value.audience.length === 0
                  ? [{ key: newDraftKey(), kind: "team", id: "" }]
                  : value.audience,
            });
          }}
        >
          <SelectTrigger id={ids.mode} width="full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {modeItems.map((item) => (
              <SelectItem key={item.value} value={item.value} label={item.label}>
                {item.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </Box>

      {value.mode === "direct" ? (
        <Box display="grid" spacing="0.75u">
          <Label htmlFor={ids.person}>
            <FormattedMessage {...messages.personLabel} />
          </Label>
          <Select
            value={value.workosUserId || null}
            disabled={disabled}
            items={[
              ...options.people.map((person) => ({ value: person.id, label: person.label })),
              // Someone who has since left stays visible until replaced.
              ...(value.workosUserId && !knownPerson
                ? [{ value: value.workosUserId, label: value.workosUserId }]
                : []),
            ]}
            onValueChange={(id) => {
              if (id) update({ workosUserId: id });
            }}
          >
            <SelectTrigger
              id={ids.person}
              width="full"
              aria-invalid={error === "person_required" || undefined}
            >
              <SelectValue placeholder={intl.formatMessage(messages.choosePerson)} />
            </SelectTrigger>
            <SelectContent>
              {options.people.map((person) => (
                <SelectItem key={person.id} value={person.id}>
                  {person.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Box>
      ) : null}

      {value.mode === "auto" ? (
        <Box display="grid" spacing="0.75u">
          <Label htmlFor={ids.strategy}>
            <FormattedMessage {...messages.strategyLabel} />
          </Label>
          <Select
            value={value.strategy}
            disabled={disabled}
            items={STRATEGIES.map((choice) => ({
              value: choice.value,
              label: intl.formatMessage(choice.label),
            }))}
            onValueChange={(strategy) => {
              const choice = STRATEGIES.find((entry) => entry.value === strategy);
              if (choice) update({ strategy: choice.value });
            }}
          >
            <SelectTrigger id={ids.strategy} width="full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STRATEGIES.map((choice) => (
                <SelectItem key={choice.value} value={choice.value}>
                  {intl.formatMessage(choice.label)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Box>
      ) : null}

      {value.mode === "claim" || value.mode === "auto" ? (
        <fieldset className="grid gap-2">
          <legend className="mb-1 text-sm font-medium">
            <FormattedMessage {...messages.audienceLabel} />
          </legend>
          {value.audience.map((row, index) => {
            const rowOptions = row.kind === "user" ? options.people : options.teams;
            const known = rowOptions.some((option) => option.id === row.id);
            const chooseLabel = intl.formatMessage(
              row.kind === "user" ? messages.choosePerson : messages.chooseTeam,
            );
            return (
              <Row key={row.key} spacing="1u" alignY="center" width="auto">
                <Select
                  value={row.kind}
                  disabled={disabled}
                  items={[
                    { value: "user", label: intl.formatMessage(messages.person) },
                    { value: "team", label: intl.formatMessage(messages.team) },
                  ]}
                  onValueChange={(kind) => {
                    if (kind === "user" || kind === "team") updateRow(row.key, { kind, id: "" });
                  }}
                >
                  <SelectTrigger
                    className="w-28 shrink-0"
                    aria-label={intl.formatMessage(messages.kindLabel, { index: index + 1 })}
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="user">{intl.formatMessage(messages.person)}</SelectItem>
                    <SelectItem value="team">{intl.formatMessage(messages.team)}</SelectItem>
                  </SelectContent>
                </Select>
                <Select
                  value={row.id || null}
                  disabled={disabled}
                  items={[
                    ...rowOptions.map((option) => ({ value: option.id, label: option.label })),
                    ...(row.id && !known ? [{ value: row.id, label: row.id }] : []),
                  ]}
                  onValueChange={(id) => {
                    if (id) updateRow(row.key, { id });
                  }}
                >
                  <SelectTrigger width="fill" aria-label={chooseLabel}>
                    <SelectValue placeholder={chooseLabel} />
                  </SelectTrigger>
                  <SelectContent>
                    {rowOptions.map((option) => (
                      <SelectItem key={option.id} value={option.id}>
                        {option.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled}
                  aria-label={intl.formatMessage(messages.removeRow, { index: index + 1 })}
                  onClick={() =>
                    update({ audience: value.audience.filter((entry) => entry.key !== row.key) })
                  }
                >
                  <TrashIcon className="size-4" />
                </Button>
              </Row>
            );
          })}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="justify-self-start"
            disabled={disabled || value.audience.length >= MAX_AUDIENCE_ROWS}
            onClick={() =>
              update({
                audience: [...value.audience, { key: newDraftKey(), kind: "team", id: "" }],
              })
            }
          >
            <PlusIcon className="size-4" />
            <FormattedMessage {...messages.addRow} />
          </Button>
        </fieldset>
      ) : null}

      {error ? (
        <Text role="alert" size="xsmall" tone="critical">
          <FormattedMessage {...assignmentDraftErrorMessage(error)} />
        </Text>
      ) : null}
    </Box>
  );
}
