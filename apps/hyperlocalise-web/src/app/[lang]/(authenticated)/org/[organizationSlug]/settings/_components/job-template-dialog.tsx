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
"use client";

import { useState, type ReactNode } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CalendarBlankIcon,
  FileDashedIcon,
  FloppyDiskIcon,
  PencilSimpleIcon,
  PlusIcon,
  ProhibitIcon,
  TextTIcon,
  TranslateIcon,
  TrashIcon,
  UserCheckIcon,
  UserMinusIcon,
  UsersIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  JobTemplateAssignmentFields,
  type JobTemplateAssigneeOptions,
} from "@/components/job-templates/job-template-assignment-fields";
import { taskAssignmentOptionsMessages } from "@/packages/jobs/completing-jobs/task-assignment-options.messages";
import { UnicornIcon } from "@/components/unicorn-icon/unicorn-icon";
import { InboxIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import { Row } from "@/components/ui/layout/row";
import { List, ListItem } from "@/components/ui/list";
import {
  OptionCheckbox,
  OptionInput,
  OptionRow,
  OptionSection,
  OptionSelect,
} from "@/components/ui/option-row";
import type { JobTemplateAssignmentMode } from "@/lib/projects/job-templates/job-template-assignment-draft";
import type {
  JobTemplateBody,
  JobTemplateStepKind,
} from "@/lib/projects/job-templates/job-template-types";

import { jobTemplateDialogMessages as messages } from "./job-template-dialog.messages";
import {
  createJobTemplatePreset,
  MAX_CLAIM_WITHIN_HOURS,
  MAX_DUE_IN_HOURS,
  MAX_JOB_TEMPLATE_FORM_STEPS,
  moveStep,
  newStepDraft,
  toJobTemplateBody,
  type JobTemplateDifferentReviewer,
  type JobTemplateFormErrors,
  type JobTemplateFormValues,
  type JobTemplatePreset,
  type JobTemplateStepDraft,
  type JobTemplateStepErrors,
} from "./job-template-form";

const TEMPLATE_ASSIGNMENT_MODES: readonly JobTemplateAssignmentMode[] = [
  "at_apply",
  "direct",
  "claim",
  "auto",
  "unassigned",
];

const PRESETS: {
  value: JobTemplatePreset;
  label: MessageDescriptor;
  hint: MessageDescriptor;
  icon: ReactNode;
}[] = [
  {
    value: "mtpe",
    label: messages.presetMtpe,
    hint: messages.presetMtpeHint,
    icon: <UnicornIcon aria-hidden className="size-4" />,
  },
  {
    value: "tep",
    label: messages.presetTep,
    hint: messages.presetTepHint,
    icon: <PencilSimpleIcon aria-hidden className="size-4 text-primary" />,
  },
  {
    value: "two_step_review",
    label: messages.presetTwoStepReview,
    hint: messages.presetTwoStepReviewHint,
    icon: <UserCheckIcon aria-hidden className="size-4 text-warning" />,
  },
  {
    value: "blank",
    label: messages.presetBlank,
    hint: messages.presetBlankHint,
    icon: <FileDashedIcon aria-hidden className="size-4" />,
  },
];

const PRESET_NAMES: Record<JobTemplatePreset, MessageDescriptor | null> = {
  mtpe: messages.presetMtpeName,
  tep: messages.presetTepName,
  two_step_review: messages.presetTwoStepReviewName,
  blank: null,
};

const STEP_KINDS: Record<JobTemplateStepKind, { label: MessageDescriptor; icon: ReactNode }> = {
  translate: {
    label: messages.stepKindTranslate,
    icon: <TranslateIcon aria-hidden className="size-4 text-info" />,
  },
  post_edit: {
    label: messages.stepKindPostEdit,
    icon: <PencilSimpleIcon aria-hidden className="size-4 text-primary" />,
  },
  proofread: {
    label: messages.stepKindProofread,
    icon: <UserCheckIcon aria-hidden className="size-4 text-warning" />,
  },
};

const DIFFERENT_REVIEWER_OPTIONS: {
  value: JobTemplateDifferentReviewer;
  label: MessageDescriptor;
  icon: ReactNode;
}[] = [
  {
    value: "none",
    label: messages.differentReviewerNone,
    icon: <ProhibitIcon aria-hidden className="size-4" />,
  },
  {
    value: "previous",
    label: messages.differentReviewerPrevious,
    icon: <UserMinusIcon aria-hidden className="size-4" />,
  },
  {
    value: "all_earlier",
    label: messages.differentReviewerAllEarlier,
    icon: <UsersIcon aria-hidden className="size-4" />,
  },
];

export type JobTemplateDialogMode = "create" | "edit" | "view";

type JobTemplateDialogProps = {
  open: boolean;
  mode: JobTemplateDialogMode;
  /** For `create`, ignored: the dialog starts from the MTPE preset. */
  initialValues: JobTemplateFormValues;
  assigneeOptions: JobTemplateAssigneeOptions;
  isSaving: boolean;
  /** Shows that the last save hit a newer version, now loaded into `initialValues`. */
  conflict: boolean;
  /** The name that the last save was refused for, because another template has it. */
  takenName?: string | null;
  /** Why the last save didn't work, as the `notice` of `useFailureNotice`. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: JobTemplateBody) => void;
};

/** Makes, changes or shows a job template: its name, then a section for each step. */
export function JobTemplateDialog(props: JobTemplateDialogProps) {
  const { open, mode, initialValues } = props;
  // What it opened with stays while it closes.
  const [opened, setOpened] = useState({ open, mode, initialValues, count: 0 });
  if (open !== opened.open) {
    setOpened(open ? { open, mode, initialValues, count: opened.count + 1 } : { ...opened, open });
  }
  return (
    <JobTemplateForm
      {...props}
      key={opened.count}
      mode={opened.mode}
      initialValues={open ? initialValues : opened.initialValues}
    />
  );
}

function JobTemplateForm({
  open,
  mode,
  initialValues,
  assigneeOptions,
  isSaving,
  conflict,
  takenName,
  failure,
  onOpenChange,
  onSubmit,
}: JobTemplateDialogProps) {
  const intl = useIntl();
  const readOnly = mode === "view";
  const disabled = isSaving || readOnly;
  const presetName = (preset: JobTemplatePreset) => {
    const name = PRESET_NAMES[preset];
    return name ? intl.formatMessage(name) : "";
  };
  const presetFor = (preset: JobTemplatePreset) =>
    createJobTemplatePreset(preset, presetName(preset), {
      first: intl.formatMessage(messages.presetFirstReviewTitle),
      second: intl.formatMessage(messages.presetSecondReviewTitle),
    });
  const [preset, setPreset] = useState<JobTemplatePreset>("mtpe");
  const [values, setValues] = useState<JobTemplateFormValues>(() =>
    mode === "create" ? presetFor("mtpe") : initialValues,
  );
  // Errors show from the first try to save, and each goes away once it is fixed.
  const [tried, setTried] = useState(false);
  // A newer version that someone else saved takes the place of what is here.
  const [loadedValues, setLoadedValues] = useState(initialValues);
  if (initialValues !== loadedValues && open) {
    setLoadedValues(initialValues);
    setValues(initialValues);
    setTried(false);
  }

  const result = toJobTemplateBody(values);
  const errors: JobTemplateFormErrors = tried && !result.ok ? result.errors : {};

  const update = (patch: Partial<JobTemplateFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));
  const updateStep = (key: string, patch: Partial<JobTemplateStepDraft>) =>
    setValues((current) => ({
      ...current,
      steps: current.steps.map((step) => (step.key === key ? { ...step, ...patch } : step)),
    }));
  const addStep = (kind: JobTemplateStepKind) =>
    setValues((current) => ({
      ...current,
      steps: [...current.steps, newStepDraft(kind, current.steps)],
    }));

  function choosePreset(next: JobTemplatePreset) {
    // A name and description that people wrote themselves stay.
    setValues((current) => ({
      ...presetFor(next),
      description: current.description,
      ...(current.name.trim() && current.name !== presetName(preset) ? { name: current.name } : {}),
    }));
    setPreset(next);
    setTried(false);
  }

  function handleSubmit() {
    if (result.ok) onSubmit(result.body);
    else setTried(true);
  }

  const nameError =
    errors.name === "required"
      ? intl.formatMessage(messages.nameRequired)
      : errors.name === "too_long"
        ? intl.formatMessage(messages.nameTooLong)
        : takenName && values.name.trim() === takenName
          ? intl.formatMessage(messages.nameTaken)
          : undefined;
  const stepsError =
    errors.steps === "required"
      ? intl.formatMessage(messages.stepsRequired)
      : errors.steps === "too_many"
        ? intl.formatMessage(messages.stepsTooMany)
        : errors.steps === "translate_order"
          ? intl.formatMessage(messages.stepsTranslateOrder)
          : undefined;
  const wrongSteps = values.steps.flatMap((step, index) =>
    errors.stepErrors?.[step.key] ? [intl.formatNumber(index + 1)] : [],
  );
  const full = values.steps.length >= MAX_JOB_TEMPLATE_FORM_STEPS;

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSaving) return;
        onOpenChange(nextOpen);
      }}
      size="2xl"
      title={
        <FormattedMessage
          {...(mode === "create"
            ? messages.createTitle
            : mode === "edit"
              ? messages.editTitle
              : messages.viewTitle)}
        />
      }
      description={<FormattedMessage {...messages.description} />}
      showDescription
      errors={[
        stepsError,
        wrongSteps.length > 0
          ? intl.formatMessage(messages.stepsToFix, {
              count: wrongSteps.length,
              steps: intl.formatList(wrongSteps),
            })
          : undefined,
      ]}
      failure={failure}
      warning={conflict ? <FormattedMessage {...messages.conflict} /> : null}
      note={mode === "edit" ? <FormattedMessage {...messages.editNote} /> : null}
      closeOnly={readOnly ? <FormattedMessage {...messages.close} /> : undefined}
      submitIcon={<FloppyDiskIcon data-icon="inline-start" />}
      submitLabel={<FormattedMessage {...messages.save} />}
      pending={isSaving}
      onSubmit={handleSubmit}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={values.name}
        disabled={disabled}
        error={nameError}
        onValueChange={(name) => update({ name })}
      />
      {readOnly && !values.description ? null : (
        <FormDialogText
          label={intl.formatMessage(messages.descriptionLabel)}
          placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
          value={values.description}
          disabled={disabled}
          maxLength={2000}
          onValueChange={(description) => update({ description })}
        />
      )}

      {mode === "create" ? (
        <OptionRow
          label={<FormattedMessage {...messages.presetLabel} />}
          help={PRESETS.filter(({ value }) => value === preset).map(({ hint }) =>
            intl.formatMessage(hint),
          )}
        >
          <OptionSelect
            label={intl.formatMessage(messages.presetLabel)}
            value={preset}
            options={PRESETS.map(({ value, label, hint, icon }) => ({
              value,
              label: intl.formatMessage(label),
              description: intl.formatMessage(hint),
              icon,
            }))}
            disabled={isSaving}
            onValueChange={choosePreset}
          />
        </OptionRow>
      ) : null}
      <OptionRow
        label={<FormattedMessage {...messages.startWithAiRow} />}
        help={values.startWithAi ? <FormattedMessage {...messages.startWithAiHint} /> : null}
      >
        <OptionCheckbox
          checked={values.startWithAi}
          disabled={disabled}
          onCheckedChange={(startWithAi) => update({ startWithAi })}
        >
          <UnicornIcon aria-hidden className="me-1.5 inline size-4 align-text-bottom" />
          <FormattedMessage {...messages.startWithAiLabel} />
        </OptionCheckbox>
      </OptionRow>

      <List ordered spacing="1.5u">
        {values.steps.map((step, index) => (
          <JobTemplateStepEditor
            key={step.key}
            step={step}
            index={index}
            count={values.steps.length}
            startWithAi={values.startWithAi}
            disabled={disabled}
            readOnly={readOnly}
            errors={errors.stepErrors?.[step.key]}
            assigneeOptions={assigneeOptions}
            onChange={(patch) => updateStep(step.key, patch)}
            onMove={(direction) =>
              setValues((current) => ({
                ...current,
                steps: moveStep(current.steps, step.key, direction),
              }))
            }
            onRemove={() =>
              setValues((current) => ({
                ...current,
                steps: current.steps.filter((entry) => entry.key !== step.key),
              }))
            }
          />
        ))}
      </List>
      {readOnly ? null : (
        <Row spacing="1u" wrap="wrap" constrainChildren={false} width="auto">
          {(
            [
              ["post_edit", messages.addPostEdit],
              ["proofread", messages.addProofread],
            ] as const
          ).map(([kind, label]) => (
            <Button
              key={kind}
              type="button"
              variant="outline"
              size="sm"
              disabled={disabled || full}
              onClick={() => addStep(kind)}
            >
              <PlusIcon data-icon="inline-start" />
              <FormattedMessage {...label} />
            </Button>
          ))}
        </Row>
      )}
    </FormDialog>
  );
}

function JobTemplateStepEditor({
  step,
  index,
  count,
  startWithAi,
  disabled,
  readOnly,
  errors,
  assigneeOptions,
  onChange,
  onMove,
  onRemove,
}: {
  step: JobTemplateStepDraft;
  index: number;
  count: number;
  /** A translate step is offered only first, in a template that does not start with AI. */
  startWithAi: boolean;
  disabled: boolean;
  readOnly: boolean;
  errors?: JobTemplateStepErrors;
  assigneeOptions: JobTemplateAssigneeOptions;
  onChange: (patch: Partial<JobTemplateStepDraft>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const position = index + 1;
  // A person translating from scratch can only be the first step, with no AI before it. A step
  // already set to translate keeps the option so it shows; saving then says what to change.
  const offerTranslate = (index === 0 && !startWithAi) || step.step === "translate";
  const kinds: JobTemplateStepKind[] = [
    ...(offerTranslate ? (["translate"] as const) : []),
    "post_edit",
    "proofread",
  ];
  const label = (message: MessageDescriptor) => intl.formatMessage(message);
  const buttons = [
    { icon: <ArrowUpIcon />, name: messages.moveUp, off: index === 0, run: () => onMove(-1) },
    {
      icon: <ArrowDownIcon />,
      name: messages.moveDown,
      off: index === count - 1,
      run: () => onMove(1),
    },
    { icon: <TrashIcon />, name: messages.removeStep, off: count <= 1, run: onRemove },
  ];

  return (
    <ListItem aria-label={intl.formatMessage(messages.stepHeading, { index: position })}>
      <OptionSection
        title={<FormattedMessage {...messages.stepHeading} values={{ index: position }} />}
        value={
          <OptionSelect
            label={label(messages.stepKindLabel)}
            value={step.step}
            options={kinds.map((kind) => ({
              value: kind,
              label: label(STEP_KINDS[kind].label),
              icon: STEP_KINDS[kind].icon,
            }))}
            disabled={disabled}
            onValueChange={(kind) => onChange({ step: kind })}
          />
        }
        actions={
          readOnly
            ? null
            : buttons.map(({ icon, name, off, run }) => (
                <Button
                  key={name.id}
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  disabled={disabled || off}
                  aria-label={intl.formatMessage(name, { index: position })}
                  onClick={run}
                >
                  {icon}
                </Button>
              ))
        }
      >
        <OptionRow
          label={<FormattedMessage {...messages.stepTitleLabel} />}
          error={errors?.title ? label(messages.nameTooLong) : null}
        >
          <OptionInput
            label={label(messages.stepTitleLabel)}
            icon={<TextTIcon />}
            width="full"
            value={step.title}
            placeholder={label(STEP_KINDS[step.step].label)}
            maxLength={120}
            invalid={Boolean(errors?.title)}
            disabled={disabled}
            onValueChange={(title) => onChange({ title })}
          />
        </OptionRow>
        <JobTemplateAssignmentFields
          value={step.assignment}
          options={assigneeOptions}
          modes={TEMPLATE_ASSIGNMENT_MODES}
          disabled={disabled}
          error={errors?.assignment}
          onChange={(assignment) => onChange({ assignment })}
        />
        {step.assignment.mode === "claim" ? (
          <OptionRow
            label={<FormattedMessage {...taskAssignmentOptionsMessages.claimWithinLabel} />}
            help={<FormattedMessage {...taskAssignmentOptionsMessages.claimWithinHelp} />}
            error={
              errors?.claimWithinHours
                ? intl.formatMessage(messages.hoursInvalid, { max: MAX_CLAIM_WITHIN_HOURS })
                : null
            }
          >
            <OptionInput
              label={label(taskAssignmentOptionsMessages.claimWithinLabel)}
              icon={<InboxIcon />}
              inputMode="numeric"
              value={step.claimWithinHours}
              placeholder={label(taskAssignmentOptionsMessages.claimWithinNever)}
              invalid={Boolean(errors?.claimWithinHours)}
              disabled={disabled}
              onValueChange={(claimWithinHours) => onChange({ claimWithinHours })}
            />
          </OptionRow>
        ) : null}
        <OptionRow
          label={<FormattedMessage {...messages.dueInHoursLabel} />}
          error={
            errors?.dueInHours
              ? intl.formatMessage(messages.hoursInvalid, { max: MAX_DUE_IN_HOURS })
              : null
          }
        >
          <OptionInput
            label={label(messages.dueInHoursLabel)}
            icon={<CalendarBlankIcon />}
            inputMode="numeric"
            value={step.dueInHours}
            placeholder={label(messages.dueNever)}
            invalid={Boolean(errors?.dueInHours)}
            disabled={disabled}
            onValueChange={(dueInHours) => onChange({ dueInHours })}
          />
        </OptionRow>
        {index > 0 ? (
          <OptionRow label={<FormattedMessage {...messages.differentReviewerLabel} />}>
            <OptionSelect
              label={label(messages.differentReviewerLabel)}
              value={step.differentReviewer}
              options={DIFFERENT_REVIEWER_OPTIONS.map((option) => ({
                ...option,
                label: label(option.label),
              }))}
              disabled={disabled}
              onValueChange={(differentReviewer) => onChange({ differentReviewer })}
            />
          </OptionRow>
        ) : null}
      </OptionSection>
    </ListItem>
  );
}
