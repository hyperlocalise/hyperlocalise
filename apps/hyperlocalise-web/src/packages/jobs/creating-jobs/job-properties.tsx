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
import {
  FilesIcon,
  ProhibitIcon,
  ScissorsIcon,
  StackIcon,
  TranslateIcon,
} from "@phosphor-icons/react";
import { type MessageDescriptor, useIntl } from "react-intl";

import { JobsIcon, NeedsReviewIcon, QueuedIcon, TeamsIcon } from "@/components/ui/app-icons";
import { PersonAvatar } from "@/components/ui/person-avatar";
import { PropertyMenu } from "@/components/ui/property-menu";
import {
  peopleGroups,
  teamsGroup,
  withTeams,
} from "@/packages/workspace/choosing-people/people-options";
import type { PersonChoice, TeamChoice } from "@/packages/workspace/choosing-people/person-choice";

import { jobPropertiesMessages as messages } from "./job-properties.messages";
import type { JobStringScope } from "./job-plan";

export type JobKind = "translation" | "proofread";

type Choice<Value extends string> = {
  value: Value;
  label: MessageDescriptor;
  hint: MessageDescriptor;
  icon: ReactNode;
};

const KINDS: readonly Choice<JobKind>[] = [
  {
    value: "translation",
    label: messages.taskTypeTranslation,
    hint: messages.taskTypeTranslationHint,
    icon: <TranslateIcon className="text-info" />,
  },
  {
    value: "proofread",
    label: messages.taskTypeProofread,
    hint: messages.taskTypeProofreadHint,
    icon: <JobsIcon className="text-category-2" />,
  },
];

const SCOPES: readonly Choice<JobStringScope>[] = [
  {
    value: "all",
    label: messages.scopeAll,
    hint: messages.scopeAllHint,
    icon: <StackIcon />,
  },
  {
    value: "untranslated",
    label: messages.scopeUntranslated,
    hint: messages.scopeFilteredHint,
    icon: <QueuedIcon />,
  },
  {
    value: "unapproved",
    label: messages.scopeUnapproved,
    hint: messages.scopeFilteredHint,
    icon: <NeedsReviewIcon className="text-warning" />,
  },
];

const SPLITS: readonly Choice<"files" | "words">[] = [
  {
    value: "files",
    label: messages.splitByFiles,
    hint: messages.splitByFilesHint,
    icon: <FilesIcon />,
  },
  {
    value: "words",
    label: messages.splitByWordsLabel,
    hint: messages.splitByWordsHint,
    icon: <ScissorsIcon />,
  },
];

type FieldProps<Value> = {
  value: Value;
  onValueChange: (value: Value) => void;
  disabled: boolean;
};

/** One of a few choices, each with its icon and what it does. */
function ChoiceProperty<Value extends string>({
  name,
  searchPlaceholder,
  choices,
  value,
  onValueChange,
  disabled,
}: FieldProps<Value> & {
  name: MessageDescriptor;
  searchPlaceholder: MessageDescriptor;
  choices: readonly Choice<Value>[];
}) {
  const intl = useIntl();
  const chosen = choices.find((choice) => choice.value === value)!;
  return (
    <PropertyMenu
      name={intl.formatMessage(name)}
      icon={chosen.icon}
      value={intl.formatMessage(chosen.label)}
      searchPlaceholder={intl.formatMessage(searchPlaceholder)}
      disabled={disabled}
      groups={[
        {
          id: "choices",
          options: choices.map((choice) => ({
            value: choice.value,
            label: intl.formatMessage(choice.label),
            description: intl.formatMessage(choice.hint),
            icon: choice.icon,
            checked: choice.value === value,
            onSelect: () => onValueChange(choice.value),
          })),
        },
      ]}
    />
  );
}

export function TaskTypeProperty(props: FieldProps<JobKind>) {
  return (
    <ChoiceProperty
      {...props}
      name={messages.taskTypeLabel}
      searchPlaceholder={messages.searchTaskTypes}
      choices={KINDS}
    />
  );
}

export function StringScopeProperty(props: FieldProps<JobStringScope>) {
  return (
    <ChoiceProperty
      {...props}
      name={messages.scopeLabel}
      searchPlaceholder={messages.searchScopes}
      choices={SCOPES}
    />
  );
}

export function SplitProperty(props: FieldProps<"files" | "words">) {
  return (
    <ChoiceProperty
      {...props}
      name={messages.splitLabel}
      searchPlaceholder={messages.searchSplits}
      choices={SPLITS}
    />
  );
}

/** Whether a proofread step follows the translation, and who does it. */
export function ReviewerProperty({
  reviewers,
  teams,
  locales,
  withReviewStep,
  reviewerId,
  onChange,
  error,
  loading,
  disabled,
}: {
  reviewers: readonly PersonChoice[];
  /** Teams that can review: the first of them to claim it does it. */
  teams: readonly TeamChoice[];
  /** The languages of the job. */
  locales?: readonly string[];
  withReviewStep: boolean;
  /** Null while nobody is assigned to the step. */
  reviewerId: string | null;
  onChange: (next: { withReviewStep: boolean; reviewerId: string | null }) => void;
  error: string | null;
  loading: boolean;
  disabled: boolean;
}) {
  const intl = useIntl();
  const stepLabel = intl.formatMessage(messages.reviewStepLabel);
  const stepIcon = <JobsIcon className={withReviewStep ? "text-category-2" : undefined} />;
  const chosenId = withReviewStep ? reviewerId : null;
  const person = reviewers.find(({ id }) => id === chosenId);
  const team = teams.find(({ id }) => id === chosenId);
  const chosen = person ?? team;
  const choose = (id: string) => onChange({ withReviewStep: true, reviewerId: id });
  return (
    <PropertyMenu
      name={intl.formatMessage(messages.reviewerLabel)}
      width="xl"
      icon={
        person ? (
          <PersonAvatar
            name={person.name}
            userId={person.userId}
            avatarUrl={person.avatarUrl}
            size="xs"
          />
        ) : team ? (
          <TeamsIcon />
        ) : (
          stepIcon
        )
      }
      empty={!withReviewStep}
      value={chosen ? intl.formatMessage(messages.reviewBy, { name: chosen.name }) : stepLabel}
      searchPlaceholder={intl.formatMessage(messages.searchReviewers)}
      firstNumber={0}
      error={error}
      loading={loading}
      disabled={disabled}
      groups={[
        {
          id: "step",
          options: [
            {
              value: "none",
              label: intl.formatMessage(messages.noReviewStep),
              icon: <ProhibitIcon />,
              checked: !withReviewStep,
              onSelect: () => onChange({ withReviewStep: false, reviewerId: null }),
            },
            {
              value: "unassigned",
              label: stepLabel,
              description: intl.formatMessage(messages.reviewStepHint),
              icon: <JobsIcon className="text-category-2" />,
              checked: withReviewStep && !chosen,
              onSelect: () => onChange({ withReviewStep: true, reviewerId: null }),
            },
          ],
        },
        ...withTeams(
          peopleGroups(intl, {
            people: reviewers,
            locales,
            isChecked: (id) => id === person?.id,
            onSelect: choose,
          }),
          teamsGroup(intl, {
            teams,
            locales,
            isChecked: (id) => id === team?.id,
            onSelect: choose,
          }),
        ),
      ]}
    />
  );
}
