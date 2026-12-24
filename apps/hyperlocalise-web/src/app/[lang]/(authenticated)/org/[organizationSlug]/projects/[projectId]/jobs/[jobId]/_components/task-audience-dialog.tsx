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
import { useState } from "react";
import {
  ArrowsClockwiseIcon,
  GaugeIcon,
  HandGrabbingIcon,
  ListNumbersIcon,
  MagicWandIcon,
  UserIcon,
} from "@phosphor-icons/react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import {
  isTaskAudienceRole,
  TaskAudienceList,
  type TaskAudienceChoices,
  type TaskAudienceEntry,
} from "@/components/task-audience/task-audience-list";
import { InboxIcon } from "@/components/ui/app-icons";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";

import { taskAudienceDialogMessages as messages } from "./task-audience-dialog.messages";

export type TaskAudienceMode = "direct" | "claim" | "auto";
export type TaskAutoStrategy = "least_busy" | "round_robin" | "first";

/** The same limits as in go-svc. */
const MAX_ENTRIES = 50;
const MAX_CLAIM_WITHIN_HOURS = 24 * 30;

const NO_CHOICES: TaskAudienceChoices = { people: [], teams: [] };

function modeOptions(intl: IntlShape) {
  return [
    {
      value: "direct",
      label: intl.formatMessage(messages.modeDirect),
      description: intl.formatMessage(messages.modeDirectHint),
      icon: <UserIcon aria-hidden className="size-4" />,
    },
    {
      value: "claim",
      label: intl.formatMessage(messages.modeClaim),
      description: intl.formatMessage(messages.modeClaimHint),
      icon: <HandGrabbingIcon aria-hidden className="size-4" />,
    },
    {
      value: "auto",
      label: intl.formatMessage(messages.modeAuto),
      description: intl.formatMessage(messages.modeAutoHint),
      icon: <MagicWandIcon aria-hidden className="size-4" />,
    },
  ] as const;
}

function strategyOptions(intl: IntlShape) {
  return [
    {
      value: "least_busy",
      label: intl.formatMessage(messages.strategyLeastBusy),
      description: intl.formatMessage(messages.strategyLeastBusyHint),
      icon: <GaugeIcon aria-hidden className="size-4" />,
    },
    {
      value: "round_robin",
      label: intl.formatMessage(messages.strategyRoundRobin),
      description: intl.formatMessage(messages.strategyRoundRobinHint),
      icon: <ArrowsClockwiseIcon aria-hidden className="size-4" />,
    },
    {
      value: "first",
      label: intl.formatMessage(messages.strategyFirst),
      description: intl.formatMessage(messages.strategyFirstHint),
      icon: <ListNumbersIcon aria-hidden className="size-4" />,
    },
  ] as const;
}

/**
 * A manager changes who a task is for: one person, the first of some people and teams to claim
 * it, or one of them picked automatically (docs/adr/2026-12-05-task-audiences-design.md).
 */
export function TaskAudienceDialog({
  open,
  onOpenChange,
  organizationSlug,
  jobId,
  initial,
  queryKey,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationSlug: string;
  jobId: string;
  initial: {
    mode: TaskAudienceMode;
    strategy?: TaskAutoStrategy | null;
    claimWithinHours?: number | null;
    audience: Array<{ kind: "user" | "team"; id: string; roles: string[] | null }>;
  };
  queryKey: readonly unknown[];
  /** Runs once the page has the new audience. */
  onSaved: () => void;
}) {
  const intl = useIntl();
  const queryClient = useQueryClient();
  const { client: goSvcClient, loading: tokenLoading } = useGoSvcClient();
  const failure = useFailureNotice();
  const [mode, setMode] = useState<TaskAudienceMode>(initial.mode);
  const [strategy, setStrategy] = useState<TaskAutoStrategy>(initial.strategy ?? "least_busy");
  const [claimWithin, setClaimWithin] = useState(
    initial.claimWithinHours ? String(initial.claimWithinHours) : "",
  );
  const [audience, setAudience] = useState<TaskAudienceEntry[]>(() =>
    initial.audience.map((entry) => ({
      key: crypto.randomUUID(),
      kind: entry.kind,
      id: entry.id,
      roles: (entry.roles ?? []).filter(isTaskAudienceRole),
    })),
  );

  const choicesQuery = useQuery({
    queryKey: ["task-audience-options", organizationSlug] as const,
    enabled: open && !tokenLoading,
    queryFn: async (): Promise<TaskAudienceChoices> => {
      const [members, teams] = await Promise.all([
        goSvcClient.member.list(organizationSlug),
        goSvcClient.team.list(organizationSlug),
      ]);
      return {
        people: members.members
          .filter((member) => member.status === "active")
          .map(({ userId, displayName, email, avatarUrl }) => ({
            id: userId,
            name: displayName || email,
            email: displayName ? email : undefined,
            userId,
            avatarUrl,
          })),
        teams: teams.teams.map(({ id, name }) => ({ id, name })),
      };
    },
  });

  const hours = claimWithin.trim() === "" ? null : Number(claimWithin);
  const hoursWrong =
    hours !== null && !(Number.isInteger(hours) && hours >= 1 && hours <= MAX_CLAIM_WITHIN_HOURS);

  const save = useMutation({
    onMutate: failure.clear,
    mutationFn: () =>
      goSvcClient.job.setAudience(organizationSlug, jobId, {
        mode,
        ...(mode === "auto" ? { strategy } : {}),
        assignees:
          mode === "direct"
            ? []
            : audience.map((entry) =>
                entry.kind === "user"
                  ? { kind: "user" as const, userId: entry.id, roles: entry.roles }
                  : { kind: "team" as const, teamId: entry.id, roles: entry.roles },
              ),
        claimWithinHours: mode === "direct" ? null : hours,
      }),
    onSuccess: async () => {
      onOpenChange(false);
      await queryClient.invalidateQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey: ["jobs", organizationSlug] });
      onSaved();
    },
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
  });

  const nobodyChosen = mode !== "direct" && audience.length === 0;
  const modes = modeOptions(intl);
  const strategies = strategyOptions(intl);

  return (
    <FormDialog
      open={open}
      onOpenChange={onOpenChange}
      title={<FormattedMessage {...messages.title} />}
      description={<FormattedMessage {...messages.description} />}
      showDescription
      failure={failure.notice}
      note={nobodyChosen ? <FormattedMessage {...messages.nobodyChosen} /> : null}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitDisabled={nobodyChosen || (mode !== "direct" && hoursWrong)}
      pending={save.isPending}
      onSubmit={() => save.mutate()}
    >
      <OptionRow
        label={<FormattedMessage {...messages.modeLabel} />}
        help={modes.find((option) => option.value === mode)?.description}
      >
        <OptionSelect
          label={intl.formatMessage(messages.modeLabel)}
          value={mode}
          options={modes}
          disabled={save.isPending}
          onValueChange={setMode}
        />
      </OptionRow>
      {mode === "auto" ? (
        <OptionRow
          label={<FormattedMessage {...messages.strategyLabel} />}
          help={strategies.find((option) => option.value === strategy)?.description}
        >
          <OptionSelect
            label={intl.formatMessage(messages.strategyLabel)}
            value={strategy}
            options={strategies}
            disabled={save.isPending}
            onValueChange={setStrategy}
          />
        </OptionRow>
      ) : null}
      {mode !== "direct" ? (
        <>
          <OptionRow label={<FormattedMessage {...messages.assigneesLabel} />}>
            <TaskAudienceList
              value={audience}
              choices={choicesQuery.data ?? NO_CHOICES}
              max={MAX_ENTRIES}
              loading={choicesQuery.isPending}
              error={choicesQuery.isError ? intl.formatMessage(messages.choicesFailed) : null}
              disabled={save.isPending}
              onValueChange={setAudience}
            />
          </OptionRow>
          <OptionRow
            label={<FormattedMessage {...messages.claimWithinLabel} />}
            help={<FormattedMessage {...messages.claimWithinHelp} />}
            error={
              hoursWrong
                ? intl.formatMessage(messages.claimWithinWrong, { max: MAX_CLAIM_WITHIN_HOURS })
                : null
            }
          >
            <OptionInput
              label={intl.formatMessage(messages.claimWithinLabel)}
              value={claimWithin}
              icon={<InboxIcon />}
              inputMode="numeric"
              placeholder={intl.formatMessage(messages.claimWithinNever)}
              invalid={hoursWrong}
              disabled={save.isPending}
              onValueChange={setClaimWithin}
            />
          </OptionRow>
        </>
      ) : null}
    </FormDialog>
  );
}
