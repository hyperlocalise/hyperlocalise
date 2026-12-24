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

import { type FormEvent, type ReactNode, useEffect, useId, useState } from "react";
import { FloppyDiskIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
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
import { Label } from "@/components/ui/label";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PretranslationFields } from "@/components/projects/pretranslation-fields";
import { MemoryRoleSelect } from "@/components/translation-memory/memory-role-select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import type {
  ApprovedTranslationsOnSourceChange,
  ProjectDeliveryRequirement,
} from "@/lib/go-svc/go-svc-client.types";
import type { JobTemplateOption } from "@/lib/projects/job-templates/use-job-template-options";

import { DefaultJobTemplateSelect } from "../../projects/_components/default-job-template-select";
import {
  ProjectSourceLocalePicker,
  ProjectTargetLocalesPicker,
} from "../../projects/_components/project-locale-picker";
import { projectTemplateDialogMessages as messages } from "./project-template-dialog.messages";
import {
  keepGlossariesForSourceLocale,
  memoryRoleOf,
  setTemplateMemoryRole,
  toggleOrderedId,
  toggleTemplateMemory,
  validateProjectTemplateForm,
  type ProjectTemplateFormErrors,
  type ProjectTemplateFormValues,
  type ProjectTemplateGlossaryOption,
} from "./project-template-form";

const NO_TEAM_VALUE = "__creator_team__";

export type ProjectTemplateResourceOption = {
  id: string;
  name: string;
  /** For a memory: false when it cannot be a Master TM (external, draft or archived). */
  /** False for an external, draft or archived memory, which can be neither Working nor Master. */
  canWrite?: boolean;
};

export function ProjectTemplateDialog({
  open,
  mode,
  initialValues,
  teams,
  memories,
  glossaries,
  jobTemplates = [],
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  mode: "create" | "edit";
  initialValues: ProjectTemplateFormValues;
  teams: readonly ProjectTemplateResourceOption[];
  memories: readonly ProjectTemplateResourceOption[];
  glossaries: readonly ProjectTemplateGlossaryOption[];
  /** Active job templates for the default job template select. */
  jobTemplates?: readonly JobTemplateOption[];
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ProjectTemplateFormValues) => void;
}) {
  const intl = useIntl();
  const [values, setValues] = useState(initialValues);
  const [errors, setErrors] = useState<ProjectTemplateFormErrors>({});
  const ids = {
    name: useId(),
    description: useId(),
    projectDescription: useId(),
    translationContext: useId(),
    team: useId(),
    memoryRole: useId(),
    sourceChange: useId(),
    delivery: useId(),
    sourceTextEditable: useId(),
    sourceReviewRequired: useId(),
    grouping: useId(),
    placeholderPatterns: useId(),
  };

  useEffect(() => {
    if (open) {
      setValues(initialValues);
      setErrors({});
    }
  }, [initialValues, open]);

  const matchingGlossaries = glossaries.filter(
    (glossary) => glossary.sourceLocale === values.sourceLocale,
  );
  const update = (patch: Partial<ProjectTemplateFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const nextErrors = validateProjectTemplateForm(values, intl);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) {
      onSubmit(values);
    }
  }

  const teamItems = [
    { value: NO_TEAM_VALUE, label: intl.formatMessage(messages.creatorTeam) },
    ...teams.map((team) => ({ value: team.id, label: team.name })),
  ];
  const deliveryItems: { value: ProjectDeliveryRequirement; label: string }[] = [
    { value: "any", label: intl.formatMessage(messages.deliveryAny) },
    { value: "approved", label: intl.formatMessage(messages.deliveryApproved) },
    { value: "one_review", label: intl.formatMessage(messages.deliveryOneReview) },
    { value: "two_reviews", label: intl.formatMessage(messages.deliveryTwoReviews) },
  ];
  const sourceChangeItems: { value: ApprovedTranslationsOnSourceChange; label: string }[] = [
    { value: "stay_approved", label: intl.formatMessage(messages.sourceChangeStayApproved) },
    { value: "needs_review", label: intl.formatMessage(messages.sourceChangeNeedsReview) },
  ];

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && isSaving) {
          return;
        }
        onOpenChange(nextOpen);
      }}
    >
      <DialogContent size="2xl" scroll="body" padding="0" spacing="0">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader inset="standard" divider>
            <DialogTitle>
              <FormattedMessage
                {...(mode === "edit" ? messages.editTitle : messages.createTitle)}
              />
            </DialogTitle>
            <DialogDescription>
              <FormattedMessage {...messages.dialogDescription} />
            </DialogDescription>
          </DialogHeader>
          <ScrollArea overscroll="contain" height="fill">
            <Box display="grid" spacing="3u" paddingX="3u" paddingY="2u">
              <Field density="compact">
                <FieldLabel htmlFor={ids.name}>
                  <FormattedMessage {...messages.nameLabel} />
                </FieldLabel>
                <Input
                  id={ids.name}
                  value={values.name}
                  disabled={isSaving}
                  aria-invalid={Boolean(errors.name)}
                  placeholder={intl.formatMessage(messages.namePlaceholder)}
                  onChange={(event) => update({ name: event.target.value })}
                />
                <FieldError errors={errors.name ? [{ message: errors.name }] : undefined} />
              </Field>
              <Field density="compact">
                <FieldLabel htmlFor={ids.description}>
                  <FormattedMessage {...messages.descriptionLabel} />
                </FieldLabel>
                <Input
                  id={ids.description}
                  value={values.description}
                  disabled={isSaving}
                  aria-invalid={Boolean(errors.description)}
                  placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
                  onChange={(event) => update({ description: event.target.value })}
                />
                <FieldError
                  errors={errors.description ? [{ message: errors.description }] : undefined}
                />
              </Field>

              <ProjectSourceLocalePicker
                value={values.sourceLocale}
                disabled={isSaving}
                error={errors.sourceLocale}
                onChange={(sourceLocale) =>
                  update({
                    sourceLocale,
                    glossaryIds: keepGlossariesForSourceLocale(
                      values.glossaryIds,
                      glossaries,
                      sourceLocale,
                    ),
                  })
                }
              />
              <ProjectTargetLocalesPicker
                value={values.targetLocales}
                sourceLocale={values.sourceLocale}
                disabled={isSaving}
                error={errors.targetLocales}
                onChange={(targetLocales) => update({ targetLocales })}
              />

              <Field density="compact">
                <FieldLabel htmlFor={ids.team}>
                  <FormattedMessage {...messages.teamLabel} />
                </FieldLabel>
                <Select
                  value={values.teamId ?? NO_TEAM_VALUE}
                  items={teamItems}
                  disabled={isSaving}
                  onValueChange={(value) => {
                    if (value) {
                      update({ teamId: value === NO_TEAM_VALUE ? null : value });
                    }
                  }}
                >
                  <SelectTrigger id={ids.team}>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {teamItems.map((item) => (
                      <SelectItem key={item.value} value={item.value} label={item.label}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </Field>

              <DefaultJobTemplateSelect
                value={values.defaultJobTemplateId}
                options={jobTemplates}
                disabled={isSaving}
                description={<FormattedMessage {...messages.defaultJobTemplateHint} />}
                onChange={(defaultJobTemplateId) => update({ defaultJobTemplateId })}
              />

              <ResourcePicker
                legend={intl.formatMessage(messages.memoriesLabel)}
                hint={intl.formatMessage(messages.memoriesHint)}
                empty={intl.formatMessage(messages.memoriesEmpty)}
                options={memories}
                selected={values.memoryIds}
                disabled={isSaving}
                error={errors.memoryIds}
                onToggle={(id) =>
                  update(
                    toggleTemplateMemory(
                      values,
                      id,
                      (memoryId) =>
                        memories.find((memory) => memory.id === memoryId)?.canWrite !== false,
                    ),
                  )
                }
                renderSelected={(option) => {
                  const memoryRole = memoryRoleOf(values, option.id);
                  return (
                    <MemoryRoleSelect
                      id={`${ids.memoryRole}-${option.id}`}
                      role={memoryRole.role}
                      autoPromote={memoryRole.autoPromote}
                      disabled={isSaving}
                      masterDisabled={option.canWrite === false}
                      workingDisabled={option.canWrite === false}
                      onRoleChange={(role) =>
                        update({
                          memoryRoles: setTemplateMemoryRole(values.memoryRoles, option.id, {
                            role,
                          }),
                        })
                      }
                      onAutoPromoteChange={(autoPromote) =>
                        update({
                          memoryRoles: setTemplateMemoryRole(values.memoryRoles, option.id, {
                            autoPromote,
                          }),
                        })
                      }
                    />
                  );
                }}
              />
              <ResourcePicker
                legend={intl.formatMessage(messages.glossariesLabel)}
                hint={intl.formatMessage(messages.glossariesHint, { locale: values.sourceLocale })}
                empty={intl.formatMessage(messages.glossariesEmpty, {
                  locale: values.sourceLocale,
                })}
                options={matchingGlossaries}
                selected={values.glossaryIds}
                disabled={isSaving}
                error={errors.glossaryIds}
                onToggle={(id) => update({ glossaryIds: toggleOrderedId(values.glossaryIds, id) })}
              />

              <Field density="compact">
                <FieldLabel htmlFor={ids.projectDescription}>
                  <FormattedMessage {...messages.projectDescriptionLabel} />
                </FieldLabel>
                <Textarea
                  id={ids.projectDescription}
                  value={values.projectDescription}
                  disabled={isSaving}

                  aria-invalid={Boolean(errors.projectDescription)}
                  onChange={(event) => update({ projectDescription: event.target.value })}
                />
                <FieldError
                  errors={
                    errors.projectDescription ? [{ message: errors.projectDescription }] : undefined
                  }
                />
              </Field>
              <Field density="compact">
                <FieldLabel htmlFor={ids.translationContext}>
                  <FormattedMessage {...messages.translationContextLabel} />
                </FieldLabel>
                <Textarea
                  id={ids.translationContext}
                  value={values.translationContext}
                  disabled={isSaving}
                  minHeight="medium"
                  aria-invalid={Boolean(errors.translationContext)}
                  placeholder={intl.formatMessage(messages.translationContextPlaceholder)}
                  onChange={(event) => update({ translationContext: event.target.value })}
                />
                <FieldError
                  errors={
                    errors.translationContext ? [{ message: errors.translationContext }] : undefined
                  }
                />
              </Field>

              <Box display="grid" spacing="2u" borderRadius="medium" border="standard" padding="2u">
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor={ids.sourceTextEditable}>
                      <FormattedMessage {...messages.sourceTextEditableLabel} />
                    </FieldLabel>
                    <FieldDescription>
                      <FormattedMessage {...messages.sourceTextEditableHint} />
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id={ids.sourceTextEditable}
                    checked={values.sourceTextEditable}
                    disabled={isSaving}
                    onCheckedChange={(checked) => update({ sourceTextEditable: checked })}
                  />
                </Field>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor={ids.sourceReviewRequired}>
                      <FormattedMessage {...messages.sourceReviewRequiredLabel} />
                    </FieldLabel>
                    <FieldDescription>
                      <FormattedMessage {...messages.sourceReviewRequiredHint} />
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id={ids.sourceReviewRequired}
                    checked={values.sourceReviewRequired}
                    disabled={isSaving}
                    onCheckedChange={(checked) => update({ sourceReviewRequired: checked })}
                  />
                </Field>
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel htmlFor={ids.grouping}>
                      <FormattedMessage {...messages.groupingLabel} />
                    </FieldLabel>
                    <FieldDescription>
                      <FormattedMessage {...messages.groupingHint} />
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    id={ids.grouping}
                    checked={values.automaticallyGroupIdenticalStrings}
                    disabled={isSaving}
                    onCheckedChange={(checked) =>
                      update({ automaticallyGroupIdenticalStrings: checked })
                    }
                  />
                </Field>
                <Field density="compact">
                  <FieldLabel htmlFor={ids.sourceChange}>
                    <FormattedMessage {...messages.sourceChangeLabel} />
                  </FieldLabel>
                  <Select
                    items={sourceChangeItems}
                    value={values.approvedTranslationsOnSourceChange}
                    disabled={isSaving}
                    onValueChange={(value) => {
                      if (value === "stay_approved" || value === "needs_review") {
                        update({ approvedTranslationsOnSourceChange: value });
                      }
                    }}
                  >
                    <SelectTrigger id={ids.sourceChange}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {sourceChangeItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
                <Field density="compact">
                  <FieldLabel htmlFor={ids.delivery}>
                    <FormattedMessage {...messages.deliveryLabel} />
                  </FieldLabel>
                  <FieldDescription>
                    <FormattedMessage {...messages.deliveryHint} />
                  </FieldDescription>
                  <Select
                    items={deliveryItems}
                    value={values.deliveryRequirement}
                    disabled={isSaving}
                    onValueChange={(value) => {
                      if (value) update({ deliveryRequirement: value });
                    }}
                  >
                    <SelectTrigger id={ids.delivery}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {deliveryItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              </Box>

              <PretranslationFields
                idPrefix="project-template-pretranslation"
                value={values.pretranslation}
                disabled={isSaving}
                onChange={(change) =>
                  update({ pretranslation: { ...values.pretranslation, ...change } })
                }
              />

              <ProjectTemplateQualityFields
                values={values}
                errors={errors}
                disabled={isSaving}
                placeholderPatternsId={ids.placeholderPatterns}
                onChange={update}
              />
            </Box>
          </ScrollArea>
          <DialogFooter inset="standard" divider>
            <Button
              type="button"
              variant="outline"
              disabled={isSaving}
              onClick={() => onOpenChange(false)}
            >
              <FormattedMessage {...messages.cancel} />
            </Button>
            <Button
              type="submit"
              pending={isSaving}
              pendingLabel={<FormattedMessage {...messages.saving} />}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...messages.save} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * QA settings new projects copy. Custom QA checks and scoring come from saving a project as a
 * template (or the API); here they can be reset to the project defaults.
 */
function ProjectTemplateQualityFields({
  values,
  errors,
  disabled,
  placeholderPatternsId,
  onChange,
}: {
  values: ProjectTemplateFormValues;
  errors: ProjectTemplateFormErrors;
  disabled: boolean;
  placeholderPatternsId: string;
  onChange: (patch: Partial<ProjectTemplateFormValues>) => void;
}) {
  const hasCustomQa = values.qaCheckPolicy !== null || values.qaScoringPolicy !== null;
  const enabledChecks = values.qaCheckPolicy
    ? Object.values(values.qaCheckPolicy).filter((setting) => setting?.enabled).length
    : 0;

  return (
    <fieldset className="grid gap-4 rounded-lg border border-border p-4">
      <legend className="px-1 text-sm font-medium">
        <FormattedMessage {...messages.qualityLegend} />
      </legend>
      <Row
        spacing="1.5u"
        alignX="spaceBetween"
        alignY="start"
        wrap="wrap"
        constrainChildren={false}
        width="auto"
      >
        <Box display="grid" spacing="0.5u">
          <Text size="small" weight="medium">
            <FormattedMessage {...messages.qaPolicyLabel} />
          </Text>
          <Box
            display="grid"
            spacing="0.25u"
            textSize="xsmall"
            textTone="subtle"
            data-testid="project-template-qa-status"
          >
            {values.qaCheckPolicy !== null ? (
              <Text size="inherit">
                <FormattedMessage
                  {...messages.qaPolicyCustomChecks}
                  values={{ checks: enabledChecks }}
                />
              </Text>
            ) : null}
            {values.qaScoringPolicy !== null ? (
              <Text size="inherit">
                <FormattedMessage {...messages.qaPolicyCustomScoring} />
              </Text>
            ) : null}
            {hasCustomQa ? null : (
              <Text size="inherit">
                <FormattedMessage {...messages.qaPolicyDefault} />
              </Text>
            )}
          </Box>
        </Box>
        {hasCustomQa ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            onClick={() => onChange({ qaCheckPolicy: null, qaScoringPolicy: null })}
          >
            <FormattedMessage {...messages.qaPolicyUseDefaults} />
          </Button>
        ) : null}
      </Row>
      <Field density="compact">
        <FieldLabel htmlFor={placeholderPatternsId}>
          <FormattedMessage {...messages.placeholderPatternsLabel} />
        </FieldLabel>
        <Textarea
          id={placeholderPatternsId}
          value={values.placeholderPatterns}
          disabled={disabled}
          rows={3}
          spellCheck={false}
          font="mono"
          placeholder="%\w+%"
          aria-invalid={errors.placeholderPatterns ? true : undefined}
          onChange={(event) => onChange({ placeholderPatterns: event.target.value })}
        />
        <FieldDescription>
          <FormattedMessage {...messages.placeholderPatternsHint} />
        </FieldDescription>
        <FieldError
          errors={
            errors.placeholderPatterns ? [{ message: errors.placeholderPatterns }] : undefined
          }
        />
      </Field>
    </fieldset>
  );
}

/** A checklist whose picks keep the order they were chosen in, shown as priorities. */
function ResourcePicker({
  legend,
  hint,
  empty,
  options,
  selected,
  disabled,
  error,
  onToggle,
  renderSelected,
}: {
  legend: string;
  hint: string;
  empty: string;
  options: readonly ProjectTemplateResourceOption[];
  selected: readonly string[];
  disabled: boolean;
  error?: string;
  onToggle: (id: string) => void;
  /** Extra controls on a selected row, such as a memory's role. */
  renderSelected?: (option: ProjectTemplateResourceOption) => ReactNode;
}) {
  const baseId = useId();
  return (
    <fieldset className="grid gap-2">
      <legend className="text-sm font-medium">{legend}</legend>
      <Text size="xsmall" tone="subtle">
        {hint}
      </Text>
      {options.length === 0 ? (
        <Text size="small" tone="subtle">
          {empty}
        </Text>
      ) : (
        <ScrollArea maxHeight="medium" overscroll="contain" frame="outline">
          <Box display="grid" spacing="0.5u" padding="1u">
            {options.map((option) => {
              const position = selected.indexOf(option.id);
              const checkboxId = `${baseId}-${option.id}`;
              return (
                <Box key={option.id} display="flex" alignY="center" spacing="1u" padding="0.5u">
                  <Checkbox
                    id={checkboxId}
                    checked={position >= 0}
                    disabled={disabled}
                    onCheckedChange={() => onToggle(option.id)}
                  />
                  <Box flexSize="fill">
                    <Label htmlFor={checkboxId} weight="regular" lineClamp={1}>
                      {option.name}
                    </Label>
                  </Box>
                  {position >= 0 && renderSelected ? renderSelected(option) : null}
                  {position >= 0 ? (
                    <Text tagName="span" numeric="tabular" size="xsmall" tone="subtle">
                      {position + 1}
                    </Text>
                  ) : null}
                </Box>
              );
            })}
          </Box>
        </ScrollArea>
      )}
      <FieldError errors={error ? [{ message: error }] : undefined} />
    </fieldset>
  );
}
