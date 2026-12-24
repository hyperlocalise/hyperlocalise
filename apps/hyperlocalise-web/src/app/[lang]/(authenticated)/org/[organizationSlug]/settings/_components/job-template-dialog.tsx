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

import { Alert, AlertDescription } from "@/components/ui/alert";
import { type FormEvent, useEffect, useId, useState } from "react";
import {
  ArrowDownIcon,
  ArrowUpIcon,
  FloppyDiskIcon,
  PlusIcon,
  TrashIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import {
  JobTemplateAssignmentFields,
  type JobTemplateAssigneeOptions,
} from "@/components/job-templates/job-template-assignment-fields";
import { Grid } from "@/components/ui/layout/grid";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldDescription,
  FieldError,
  FieldLabel,
  FieldContent,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text, Title } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type { JobTemplateAssignmentMode } from "@/lib/projects/job-templates/job-template-assignment-draft";
import type {
  JobTemplateBody,
  JobTemplateStepKind,
} from "@/lib/projects/job-templates/job-template-types";
import { cn } from "@/lib/primitives/cn";
import { List, ListItem } from "@/components/ui/list";

import { jobTemplateDialogMessages as messages } from "./job-template-dialog.messages";
import {
  createJobTemplatePreset,
  MAX_JOB_TEMPLATE_FORM_STEPS,
  moveStep,
  newStepDraft,
  toJobTemplateBody,
  type JobTemplateDifferentReviewer,
  type JobTemplateFormErrors,
  type JobTemplateFormValues,
  type JobTemplatePreset,
  type JobTemplateStepDraft,
} from "./job-template-form";

const TEMPLATE_ASSIGNMENT_MODES: readonly JobTemplateAssignmentMode[] = [
  "at_apply",
  "direct",
  "claim",
  "auto",
  "unassigned",
];

const PRESETS: { value: JobTemplatePreset; label: MessageDescriptor; hint: MessageDescriptor }[] = [
  { value: "mtpe", label: messages.presetMtpe, hint: messages.presetMtpeHint },
  { value: "tep", label: messages.presetTep, hint: messages.presetTepHint },
  {
    value: "two_step_review",
    label: messages.presetTwoStepReview,
    hint: messages.presetTwoStepReviewHint,
  },
  { value: "blank", label: messages.presetBlank, hint: messages.presetBlankHint },
];

const PRESET_NAMES: Record<JobTemplatePreset, MessageDescriptor | null> = {
  mtpe: messages.presetMtpeName,
  tep: messages.presetTepName,
  two_step_review: messages.presetTwoStepReviewName,
  blank: null,
};

const DIFFERENT_REVIEWER_OPTIONS: {
  value: JobTemplateDifferentReviewer;
  label: MessageDescriptor;
}[] = [
  { value: "none", label: messages.differentReviewerNone },
  { value: "previous", label: messages.differentReviewerPrevious },
  { value: "all_earlier", label: messages.differentReviewerAllEarlier },
];

export type JobTemplateDialogMode = "create" | "edit" | "view";

export function JobTemplateDialog({
  open,
  mode,
  initialValues,
  assigneeOptions,
  isSaving,
  conflict,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  mode: JobTemplateDialogMode;
  /** For `create`, ignored: the dialog starts from the MTPE preset. */
  initialValues: JobTemplateFormValues;
  assigneeOptions: JobTemplateAssigneeOptions;
  isSaving: boolean;
  /** Shows that the last save hit a newer version, now loaded into `initialValues`. */
  conflict: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (body: JobTemplateBody) => void;
}) {
  const intl = useIntl();
  const readOnly = mode === "view";
  const disabled = isSaving || readOnly;
  const presetFor = (preset: JobTemplatePreset) => {
    const name = PRESET_NAMES[preset];
    return createJobTemplatePreset(preset, name ? intl.formatMessage(name) : "", {
      first: intl.formatMessage(messages.presetFirstReviewTitle),
      second: intl.formatMessage(messages.presetSecondReviewTitle),
    });
  };
  const [preset, setPreset] = useState<JobTemplatePreset>("mtpe");
  const [values, setValues] = useState<JobTemplateFormValues>(initialValues);
  const [errors, setErrors] = useState<JobTemplateFormErrors>({});
  const ids = { name: useId(), description: useId(), startWithAi: useId() };

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (mode === "create") {
      setPreset("mtpe");
      setValues(presetFor("mtpe"));
    } else {
      setValues(initialValues);
    }
    // presetFor only reads intl, which does not change while the dialog is open.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialValues, mode, open]);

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

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (readOnly) return;
    const result = toJobTemplateBody(values);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    onSubmit(result.body);
  }

  const nameError =
    errors.name === "required"
      ? intl.formatMessage(messages.nameRequired)
      : errors.name === "too_long"
        ? intl.formatMessage(messages.nameTooLong)
        : null;
  const stepsError =
    errors.steps === "required"
      ? intl.formatMessage(messages.stepsRequired)
      : errors.steps === "too_many"
        ? intl.formatMessage(messages.stepsTooMany)
        : errors.steps === "translate_order"
          ? intl.formatMessage(messages.stepsTranslateOrder)
          : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSaving) return;
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="2xl" scroll="body" padding="0" spacing="0">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader inset="standard" divider>
            <DialogTitle>
              <FormattedMessage
                {...(mode === "create"
                  ? messages.createTitle
                  : mode === "edit"
                    ? messages.editTitle
                    : messages.viewTitle)}
              />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.dialogDescription} />
            </DialogDescription>
          </DialogHeader>

          <ScrollArea overscroll="contain" height="fill">
            <Box display="grid" spacing="2.5u" paddingX="3u" paddingY="2u">
              {conflict ? (
                <Alert announce="urgent" intent="warning" size="compact">
                  <WarningIcon weight="fill" />
                  <AlertDescription>
                    <FormattedMessage {...messages.conflict} />
                  </AlertDescription>
                </Alert>
              ) : null}

              {mode === "create" ? (
                <fieldset className="grid gap-2">
                  <legend className="mb-1 text-sm font-medium">
                    <FormattedMessage {...messages.presetLabel} />
                  </legend>
                  <Grid columns={{ small: 2, base: 1 }} spacing="1u">
                    {PRESETS.map((choice) => (
                      <button
                        key={choice.value}
                        type="button"
                        aria-pressed={preset === choice.value}
                        disabled={isSaving}
                        className={cn(
                          "grid gap-0.5 rounded-lg border border-border px-3 py-2 text-start text-sm transition-colors hover:bg-accent-muted",
                          preset === choice.value && "border-primary bg-primary-muted",
                        )}
                        onClick={() => {
                          setPreset(choice.value);
                          setValues(presetFor(choice.value));
                          setErrors({});
                        }}
                      >
                        <Text tagName="span" weight="medium" size="inherit">
                          {intl.formatMessage(choice.label)}
                        </Text>
                        <Text tagName="span" size="xsmall" tone="subtle">
                          {intl.formatMessage(choice.hint)}
                        </Text>
                      </button>
                    ))}
                  </Grid>
                </fieldset>
              ) : null}

              <Field density="compact">
                <FieldLabel htmlFor={ids.name}>
                  <FormattedMessage {...messages.nameLabel} />
                </FieldLabel>
                <Input
                  id={ids.name}
                  value={values.name}
                  disabled={disabled}
                  aria-invalid={Boolean(nameError)}
                  onChange={(event) => update({ name: event.target.value })}
                />
                <FieldError errors={nameError ? [{ message: nameError }] : undefined} />
              </Field>

              <Field density="compact">
                <FieldLabel htmlFor={ids.description}>
                  <FormattedMessage {...messages.descriptionLabel} />
                </FieldLabel>
                <Textarea
                  id={ids.description}
                  value={values.description}
                  disabled={disabled}

                  maxLength={2000}
                  onChange={(event) => update({ description: event.target.value })}
                />
              </Field>

              <Box borderRadius="medium" border="standard" padding="2u">
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor={ids.startWithAi}>
                      <FormattedMessage {...messages.startWithAiLabel} />
                    </FieldLabel>
                    <FieldDescription>
                      <FormattedMessage {...messages.startWithAiHint} />
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id={ids.startWithAi}
                    checked={values.startWithAi}
                    disabled={disabled}
                    onCheckedChange={(checked) => update({ startWithAi: checked })}
                  />
                </Field>
              </Box>

              <Box tagName="section" display="grid" spacing="1.5u">
                <Title tagName="h3" size="xxsmall" weight="medium">
                  <FormattedMessage {...messages.stepsLabel} />
                </Title>
                {stepsError ? (
                  <Text role="alert" size="xsmall" tone="critical">
                    {stepsError}
                  </Text>
                ) : null}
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
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={disabled || values.steps.length >= MAX_JOB_TEMPLATE_FORM_STEPS}
                      onClick={() => addStep("post_edit")}
                    >
                      <PlusIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.addPostEdit} />
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={disabled || values.steps.length >= MAX_JOB_TEMPLATE_FORM_STEPS}
                      onClick={() => addStep("proofread")}
                    >
                      <PlusIcon data-icon="inline-start" />
                      <FormattedMessage {...messages.addProofread} />
                    </Button>
                  </Row>
                )}
              </Box>
            </Box>
          </ScrollArea>

          <DialogFooter inset="standard" divider>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...(readOnly ? messages.close : messages.cancel)} />
            </Button>
            {readOnly ? null : (
              <Button
                type="submit"
                pending={isSaving}
                pendingLabel={<FormattedMessage {...messages.saving} />}
              >
                <FloppyDiskIcon data-icon="inline-start" />
                <FormattedMessage {...messages.save} />
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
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
  errors?: {
    title?: "too_long";
    assignment?: "person_required" | "audience_required";
    dueInHours?: "invalid";
    claimWithinHours?: "invalid";
  };
  assigneeOptions: JobTemplateAssigneeOptions;
  onChange: (patch: Partial<JobTemplateStepDraft>) => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
}) {
  const intl = useIntl();
  const ids = {
    kind: useId(),
    title: useId(),
    due: useId(),
    claimWithin: useId(),
    reviewer: useId(),
  };
  const position = index + 1;
  // A person translating from scratch can only be the first step, with no AI before it. A step
  // already set to translate keeps the option so it shows; saving then says what to change.
  const offerTranslate = (index === 0 && !startWithAi) || step.step === "translate";
  const kindItems = [
    ...(offerTranslate
      ? [{ value: "translate", label: intl.formatMessage(messages.stepKindTranslate) }]
      : []),
    { value: "post_edit", label: intl.formatMessage(messages.stepKindPostEdit) },
    { value: "proofread", label: intl.formatMessage(messages.stepKindProofread) },
  ];
  const reviewerItems = DIFFERENT_REVIEWER_OPTIONS.map((option) => ({
    value: option.value,
    label: intl.formatMessage(option.label),
  }));
  const hoursError = intl.formatMessage(messages.hoursInvalid);

  return (
    <ListItem aria-label={intl.formatMessage(messages.stepHeading, { index: position })}>
      <Box display="grid" spacing="1.5u" borderRadius="medium" border="standard" padding="2u">
        <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
          <Title tagName="h4" size="xxsmall" weight="medium">
            <FormattedMessage {...messages.stepHeading} values={{ index: position }} />
          </Title>
          {readOnly ? null : (
            <Row spacing="0.5u" width="auto">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled || index === 0}
                aria-label={intl.formatMessage(messages.moveUp, { index: position })}
                onClick={() => onMove(-1)}
              >
                <ArrowUpIcon className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled || index === count - 1}
                aria-label={intl.formatMessage(messages.moveDown, { index: position })}
                onClick={() => onMove(1)}
              >
                <ArrowDownIcon className="size-4" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                disabled={disabled || count <= 1}
                aria-label={intl.formatMessage(messages.removeStep, { index: position })}
                onClick={onRemove}
              >
                <TrashIcon className="size-4" />
              </Button>
            </Row>
          )}
        </Row>

        <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
          <Field density="compact">
            <FieldLabel htmlFor={ids.kind}>
              <FormattedMessage {...messages.stepKindLabel} />
            </FieldLabel>
            <Select
              value={step.step}
              items={kindItems}
              disabled={disabled}
              onValueChange={(value) => {
                if (value === "translate" || value === "post_edit" || value === "proofread") {
                  onChange({ step: value });
                }
              }}
            >
              <SelectTrigger id={ids.kind} width="full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {kindItems.map((item) => (
                  <SelectItem key={item.value} value={item.value} label={item.label}>
                    {item.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
          <Field density="compact">
            <FieldLabel htmlFor={ids.title}>
              <FormattedMessage {...messages.stepTitleLabel} />
            </FieldLabel>
            <Input
              id={ids.title}
              value={step.title}
              disabled={disabled}
              maxLength={120}
              aria-invalid={Boolean(errors?.title)}
              placeholder={intl.formatMessage(messages.stepTitlePlaceholder)}
              onChange={(event) => onChange({ title: event.target.value })}
            />
            <FieldError
              errors={
                errors?.title ? [{ message: intl.formatMessage(messages.nameTooLong) }] : undefined
              }
            />
          </Field>
        </Grid>

        <JobTemplateAssignmentFields
          value={step.assignment}
          options={assigneeOptions}
          modes={TEMPLATE_ASSIGNMENT_MODES}
          disabled={disabled}
          error={errors?.assignment}
          onChange={(assignment) => onChange({ assignment })}
        />

        <Grid columns={{ small: 2, base: 1 }} spacing="1.5u">
          <Field density="compact">
            <FieldLabel htmlFor={ids.due}>
              <FormattedMessage {...messages.dueInHoursLabel} />
            </FieldLabel>
            <Input
              id={ids.due}
              type="number"
              min={1}
              max={24 * 365}
              value={step.dueInHours}
              disabled={disabled}
              aria-invalid={Boolean(errors?.dueInHours)}
              onChange={(event) => onChange({ dueInHours: event.target.value })}
            />
            <FieldError errors={errors?.dueInHours ? [{ message: hoursError }] : undefined} />
          </Field>
          {index > 0 ? (
            <Field density="compact">
              <FieldLabel htmlFor={ids.reviewer}>
                <FormattedMessage {...messages.differentReviewerLabel} />
              </FieldLabel>
              <Select
                value={step.differentReviewer}
                items={reviewerItems}
                disabled={disabled}
                onValueChange={(value) => {
                  const option = DIFFERENT_REVIEWER_OPTIONS.find((entry) => entry.value === value);
                  if (option) onChange({ differentReviewer: option.value });
                }}
              >
                <SelectTrigger id={ids.reviewer} width="full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {reviewerItems.map((item) => (
                    <SelectItem key={item.value} value={item.value} label={item.label}>
                      {item.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          ) : null}
          {step.assignment.mode === "claim" ? (
            <Field density="compact">
              <FieldLabel htmlFor={ids.claimWithin}>
                <FormattedMessage {...messages.claimWithinHoursLabel} />
              </FieldLabel>
              <Input
                id={ids.claimWithin}
                type="number"
                min={1}
                max={24 * 30}
                value={step.claimWithinHours}
                disabled={disabled}
                aria-invalid={Boolean(errors?.claimWithinHours)}
                onChange={(event) => onChange({ claimWithinHours: event.target.value })}
              />
              <FieldError
                errors={errors?.claimWithinHours ? [{ message: hoursError }] : undefined}
              />
            </Field>
          ) : null}
        </Grid>
      </Box>
    </ListItem>
  );
}
