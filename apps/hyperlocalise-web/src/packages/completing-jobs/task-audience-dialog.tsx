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
import { useState, type ReactNode } from "react";
import {
  ArrowsClockwiseIcon,
  GaugeIcon,
  HandGrabbingIcon,
  ListNumbersIcon,
  MagicWandIcon,
  UserIcon,
  type Icon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type IntlShape } from "react-intl";

import { InboxIcon } from "@/components/ui/app-icons";
import { FormDialog } from "@/components/ui/form-dialog";
import { OptionInput, OptionRow, OptionSelect } from "@/components/ui/option-row";

import {
  isTaskAudienceRole,
  TaskAudienceList,
  type TaskAudienceChoices,
  type TaskAudienceEntry,
  type TaskAudienceRole,
} from "./choosing-who/task-audience-list";
import { taskAudienceDialogMessages as messages } from "./task-audience-dialog.messages";

export type { TaskAudienceChoices } from "./choosing-who/task-audience-list";

export type TaskAudienceMode = "direct" | "claim" | "auto";
export type TaskAutoStrategy = "least_busy" | "round_robin" | "first";

/** The same limits as in go-svc. */
export type TaskAudience = {
  mode: TaskAudienceMode;
  /** Only for `auto`. */
  strategy?: TaskAutoStrategy;
  assignees: Omit<TaskAudienceEntry, "key">[];
  claimWithinHours: number | null;
};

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
  initial,
  choices = NO_CHOICES,
  choicesLoading = false,
  choicesFailed = false,
  roleIcons,
  pending,
  failure,
  onSave,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initial: {
    mode: TaskAudienceMode;
    strategy?: TaskAutoStrategy | null;
    claimWithinHours?: number | null;
    audience: Array<{ kind: "user" | "team"; id: string; roles: string[] | null }>;
  };
  /** The people and teams of the workspace. */
  choices?: TaskAudienceChoices;
  choicesLoading?: boolean;
  choicesFailed?: boolean;
  /** The icon that the app shows for each role. */
  roleIcons: Record<TaskAudienceRole, Icon>;
  pending: boolean;
  /** Why it did not save. */
  failure?: ReactNode;
  onSave: (audience: TaskAudience) => void;
}) {
  const intl = useIntl();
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

  const hours = claimWithin.trim() === "" ? null : Number(claimWithin);
  const hoursWrong =
    hours !== null && !(Number.isInteger(hours) && hours >= 1 && hours <= MAX_CLAIM_WITHIN_HOURS);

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
      failure={failure}
      note={nobodyChosen ? <FormattedMessage {...messages.nobodyChosen} /> : null}
      submitLabel={<FormattedMessage {...messages.save} />}
      submitDisabled={nobodyChosen || (mode !== "direct" && hoursWrong)}
      pending={pending}
      onSubmit={() =>
        onSave({
          mode,
          strategy: mode === "auto" ? strategy : undefined,
          assignees:
            mode === "direct" ? [] : audience.map(({ kind, id, roles }) => ({ kind, id, roles })),
          claimWithinHours: mode === "direct" ? null : hours,
        })
      }
    >
      <OptionRow
        label={<FormattedMessage {...messages.modeLabel} />}
        help={modes.find((option) => option.value === mode)?.description}
      >
        <OptionSelect
          label={intl.formatMessage(messages.modeLabel)}
          value={mode}
          options={modes}
          disabled={pending}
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
            disabled={pending}
            onValueChange={setStrategy}
          />
        </OptionRow>
      ) : null}
      {mode !== "direct" ? (
        <>
          <OptionRow label={<FormattedMessage {...messages.assigneesLabel} />}>
            <TaskAudienceList
              value={audience}
              choices={choices}
              roleIcons={roleIcons}
              max={MAX_ENTRIES}
              loading={choicesLoading}
              error={choicesFailed ? intl.formatMessage(messages.choicesFailed) : null}
              disabled={pending}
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
              disabled={pending}
              onValueChange={setClaimWithin}
            />
          </OptionRow>
        </>
      ) : null}
    </FormDialog>
  );
}
