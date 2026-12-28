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
import { useEffect, useId, useState, type ReactNode } from "react";
import {
  CalendarBlankIcon,
  CopyIcon,
  FileDashedIcon,
  FloppyDiskIcon,
  GlobeIcon,
  PlusIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { Checkbox } from "@/components/ui/checkbox";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DatePickerButton } from "@/components/ui/date-input";
import { usePassedDueDay } from "@/components/ui/due-date";
import { Field, FieldLabel } from "@/components/ui/field";
import { FormDialog, FormDialogName, FormDialogText } from "@/components/ui/form-dialog";
import type { PlanLimitProps } from "@/components/ui/plan-limit";
import { PropertyMenu, PropertyPill } from "@/components/ui/property-menu";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";
import { FIRST_DUE_DAY } from "@/lib/time-zone/due-urgency";

import {
  isEmptyValue,
  NO_CUSTOM_FIELD_VALUES,
  type CustomField,
} from "@/packages/custom-fields/defining-fields/custom-field";
import {
  draftFromValues,
  draftIsReady,
  valuesFromDraft,
  type FieldDraft,
} from "@/packages/custom-fields/filling-in-fields/field-draft";
import { FieldRows } from "@/packages/custom-fields/filling-in-fields/field-rows";
import { formatFullDay } from "@/lib/time-zone/format-timestamp";

import { projectDialogMessages as messages } from "./project-dialog.messages";
import {
  applyProjectTemplate,
  projectFormHasErrors,
  projectFormIsDirty,
  projectFormRequiresLocales,
  validateProjectForm,
  type ProjectFormErrors,
  type ProjectFormValues,
  type ProjectSource,
  type ProjectTemplateChoice,
} from "./project-form";

const NO_FIELDS: readonly CustomField[] = [];

/** Makes, copies or edits a project. */
export function ProjectDialog({
  open,
  title,
  description,
  mode,
  projectSource = "native",
  initialValues,
  templates = [],
  fields = NO_FIELDS,
  planLimit,
  canCopyAccess = false,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  mode: "create" | "edit";
  projectSource?: ProjectSource;
  initialValues: ProjectFormValues;
  /** Templates a new project can start from. Shown in create mode when there are any. */
  templates?: readonly ProjectTemplateChoice[];
  /** The workspace's own fields on projects. Shown in create mode. */
  fields?: readonly CustomField[];
  /** Offers to share a copy with the people its original is shared with. */
  canCopyAccess?: boolean;
  /** The projects that are left on the plan. Null while it is not known. */
  planLimit?: PlanLimitProps | null;
  isSaving: boolean;
  /** Why the last save didn't work. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ProjectFormValues) => void;
}) {
  const intl = useIntl();
  const [values, setValues] = useState<ProjectFormValues>(initialValues);
  const [errors, setErrors] = useState<ProjectFormErrors>({});
  const [fieldEdits, setFieldEdits] = useState<FieldDraft>({});
  const [tried, setTried] = useState(0);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const copyAccessId = useId();
  const timeZone = displayTimeZone(intl);
  const toDay = (dueAt: string | null | undefined) => (dueAt ? calendarDay(dueAt, timeZone) : "");
  const dueDay = toDay(values.dueAt);
  // A date that was already there is no slip of this form.
  const passedDueDay = usePassedDueDay(dueDay === toDay(initialValues.dueAt) ? "" : dueDay);

  useEffect(() => {
    if (open) {
      setValues(initialValues);
      setErrors({});
      setFieldEdits({});
      setTried(0);
      setConfirmDiscardOpen(false);
    }
  }, [initialValues, open]);

  const showLocaleFields = projectFormRequiresLocales(mode, projectSource);
  const shownFields = mode === "create" && projectSource === "native" ? fields : NO_FIELDS;
  const fieldDraft = {
    ...draftFromValues(shownFields, initialValues.customFields ?? NO_CUSTOM_FIELD_VALUES, intl),
    ...fieldEdits,
  };
  const showTemplatePicker = mode === "create" && !values.copyFromProjectId && templates.length > 0;
  const template = templates.find(({ id }) => id === values.templateId);
  const change = (changes: Partial<ProjectFormValues>) =>
    setValues((current) => ({ ...current, ...changes }));

  function startFrom(next: ProjectTemplateChoice | null) {
    setValues((current) => applyProjectTemplate(current, next));
    setErrors({});
  }

  function changeSourceLocale(sourceLocale: string) {
    change({
      sourceLocale,
      targetLocales: values.targetLocales.filter(
        (locale) => locale.toLowerCase() !== sourceLocale.toLowerCase(),
      ),
    });
  }

  function requestClose() {
    if (isSaving) {
      return;
    }
    if (projectFormIsDirty(values, initialValues) || Object.keys(fieldEdits).length > 0) {
      setConfirmDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  function discardChanges() {
    setConfirmDiscardOpen(false);
    onOpenChange(false);
  }

  function handleSubmit() {
    const nextErrors = validateProjectForm(values, {
      requireLocales: showLocaleFields,
      intl,
    });
    setErrors(nextErrors);
    setTried((count) => count + 1);

    if (projectFormHasErrors(nextErrors) || !draftIsReady(shownFields, fieldDraft, intl)) {
      return;
    }

    onSubmit(
      shownFields.length === 0
        ? values
        : {
            ...values,
            customFields: Object.fromEntries(
              Object.entries(valuesFromDraft(shownFields, fieldDraft, intl)).filter(
                ([, value]) => !isEmptyValue(value),
              ),
            ),
          },
    );
  }

  const properties = (
    <>
      {showLocaleFields ? (
        <>
          <LocaleMenu
            name={intl.formatMessage(messages.sourceLocaleLabel)}
            icon={<GlobeIcon />}
            value={values.sourceLocale}
            locales={COMMON_LOCALES}
            disabled={isSaving}
            onValueChange={changeSourceLocale}
          />
          <LocalesMenu
            name={intl.formatMessage(messages.targetLocalesLabel)}
            placeholder={intl.formatMessage(messages.targetLocalesPlaceholder)}
            value={values.targetLocales}
            sourceLocale={values.sourceLocale}
            disabled={isSaving}
            onValueChange={(targetLocales) => change({ targetLocales })}
          />
        </>
      ) : null}
      {showTemplatePicker ? (
        <PropertyMenu
          name={intl.formatMessage(messages.templateLabel)}
          icon={template ? <CopyIcon /> : <FileDashedIcon />}
          value={template?.name ?? intl.formatMessage(messages.blankProject)}
          searchPlaceholder={intl.formatMessage(messages.templateSearch)}
          disabled={isSaving}
          firstNumber={0}
          groups={[
            {
              id: "blank",
              options: [
                {
                  value: "blank",
                  label: intl.formatMessage(messages.blankProject),
                  icon: <FileDashedIcon />,
                  checked: !template,
                  onSelect: () => startFrom(null),
                },
              ],
            },
            {
              id: "templates",
              heading: intl.formatMessage(messages.templates),
              options: templates.map((option) => ({
                value: option.id,
                label: option.name,
                icon: <CopyIcon />,
                checked: option.id === template?.id,
                onSelect: () => startFrom(option),
              })),
            },
          ]}
        />
      ) : null}
      {projectSource === "native" ? (
        <DatePickerButton
          label={intl.formatMessage(messages.dueDateLabel)}
          value={dueDay}
          min={FIRST_DUE_DAY}
          disabled={isSaving}
          onValueChange={(day) => change({ dueAt: day ? endOfCalendarDay(day, timeZone) : null })}
          trigger={<PropertyPill icon={<CalendarBlankIcon />} empty={!dueDay} />}
        >
          {values.dueAt
            ? formatFullDay(values.dueAt, intl)
            : intl.formatMessage(messages.dueDateLabel)}
        </DatePickerButton>
      ) : null}
    </>
  );

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => (nextOpen ? onOpenChange(true) : requestClose())}
      title={title}
      description={description}
      submitLabel={
        <FormattedMessage
          {...(mode === "create" ? messages.createProject : messages.saveProject)}
        />
      }
      submitIcon={
        mode === "create" ? (
          <PlusIcon data-icon="inline-start" />
        ) : (
          <FloppyDiskIcon data-icon="inline-start" />
        )
      }
      pending={isSaving}
      onSubmit={handleSubmit}
      failure={failure}
      planLimit={mode === "create" ? planLimit : null}
      errors={[errors.sourceLocale, errors.targetLocales]}
      warning={passedDueDay}
      note={
        template ? (
          <FormattedMessage {...messages.templateHint} />
        ) : dueDay ? (
          <FormattedMessage {...messages.dueDateHint} />
        ) : null
      }
      properties={showLocaleFields || projectSource === "native" ? properties : undefined}
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={values.name}
        error={errors.name}
        disabled={isSaving}
        onValueChange={(name) => change({ name })}
      />
      <FormDialogText
        label={intl.formatMessage(messages.descriptionLabel)}
        placeholder={intl.formatMessage(messages.descriptionPlaceholder)}
        value={values.description}
        error={errors.description}
        disabled={isSaving}
        onValueChange={(text) => change({ description: text })}
      />
      {shownFields.length > 0 ? (
        <FieldRows
          fields={shownFields}
          draft={fieldDraft}
          tried={tried}
          disabled={isSaving}
          onChange={setFieldEdits}
        />
      ) : null}
      {values.copyFromProjectId && canCopyAccess ? (
        <Field orientation="horizontal">
          <Checkbox
            id={copyAccessId}
            checked={values.copyAccess ?? false}
            disabled={isSaving}
            onCheckedChange={(checked) => change({ copyAccess: checked === true })}
          />
          <FieldLabel htmlFor={copyAccessId}>
            <FormattedMessage {...messages.copyAccessLabel} />
          </FieldLabel>
        </Field>
      ) : null}
      <ConfirmDialog
        open={confirmDiscardOpen}
        onOpenChange={setConfirmDiscardOpen}
        title={<FormattedMessage {...messages.discardTitle} />}
        description={<FormattedMessage {...messages.discardDescription} />}
        cancelLabel={<FormattedMessage {...messages.keepEditing} />}
        confirmLabel={<FormattedMessage {...messages.discard} />}
        icon={TrashIcon}
        destructive
        onConfirm={discardChanges}
      />
    </FormDialog>
  );
}
