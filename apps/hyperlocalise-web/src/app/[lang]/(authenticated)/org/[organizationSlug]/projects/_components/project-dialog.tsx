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
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { type FormEvent, useEffect, useId, useState } from "react";
import { CaretDownIcon, FloppyDiskIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Checkbox } from "@/components/ui/checkbox";
import { DateInput } from "@/components/ui/date-input";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { ProjectTemplateRecord } from "@/lib/go-svc/go-svc-client.types";
import { cn } from "@/lib/primitives/cn";
import { calendarDay, displayTimeZone, endOfCalendarDay } from "@/lib/time-zone/calendar-day";

import { projectDialogMessages } from "./project-dialog.messages";
import { ProjectSourceLocalePicker, ProjectTargetLocalesPicker } from "./project-locale-picker";
import {
  applyProjectTemplate,
  projectFormHasErrors,
  projectFormIsDirty,
  projectFormRequiresLocales,
  validateProjectForm,
  type ProjectFormErrors,
  type ProjectFormValues,
} from "./project-form";
import type { ProjectListRow } from "./project-list";

const BLANK_TEMPLATE_VALUE = "__blank__";
/** Catches a year typed one digit short. */
const FIRST_DUE_DAY = "2000-01-01";

export function ProjectDialog({
  open,
  title,
  description,
  mode,
  projectSource = "native",
  initialValues,
  templates = [],
  canCopyAccess = false,
  isSaving,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  title: string;
  description: string;
  mode: "create" | "edit";
  projectSource?: ProjectListRow["source"];
  initialValues: ProjectFormValues;
  /** Templates a new project can start from. Shown in create mode when there are any. */
  templates?: readonly ProjectTemplateRecord[];
  /** Offers to share a copy with the people its original is shared with. */
  canCopyAccess?: boolean;
  isSaving: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: ProjectFormValues) => void;
}) {
  const intl = useIntl();
  const [values, setValues] = useState<ProjectFormValues>(initialValues);
  const [errors, setErrors] = useState<ProjectFormErrors>({});
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const nameId = useId();
  const nameCountId = useId();
  const descriptionId = useId();
  const descriptionCountId = useId();
  const templateId = useId();
  const copyAccessId = useId();
  const dueDateId = useId();
  const timeZone = displayTimeZone(intl);

  useEffect(() => {
    if (open) {
      setValues(initialValues);
      setErrors({});
      setConfirmDiscardOpen(false);
      setSettingsOpen(Boolean(initialValues.description.trim()));
    }
  }, [initialValues, open]);

  const showLocaleFields = projectFormRequiresLocales(mode, projectSource);
  const showTemplatePicker = mode === "create" && !values.copyFromProjectId && templates.length > 0;
  const templateItems = [
    { value: BLANK_TEMPLATE_VALUE, label: intl.formatMessage(projectDialogMessages.blankProject) },
    ...templates.map((template) => ({ value: template.id, label: template.name })),
  ];

  function requestClose() {
    if (isSaving) {
      return;
    }
    if (projectFormIsDirty(values, initialValues)) {
      setConfirmDiscardOpen(true);
      return;
    }
    onOpenChange(false);
  }

  function discardChanges() {
    setConfirmDiscardOpen(false);
    onOpenChange(false);
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const nextErrors = validateProjectForm(values, {
      requireLocales: showLocaleFields,
      intl,
    });
    setErrors(nextErrors);

    if (nextErrors.description) {
      setSettingsOpen(true);
    }

    if (projectFormHasErrors(nextErrors)) {
      return;
    }

    onSubmit(values);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen) {
          onOpenChange(true);
          return;
        }

        requestClose();
      }}
    >
      <DialogContent size="lg" scroll="body" padding="0" spacing="0">
        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <DialogHeader inset="standard" divider>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <ScrollArea overscroll="contain" height="fill">
            <Box display="grid" spacing="2u" paddingX="3u" paddingY="2u">
              {showTemplatePicker ? (
                <Field density="compact">
                  <FieldLabel htmlFor={templateId}>
                    <FormattedMessage {...projectDialogMessages.templateLabel} />
                  </FieldLabel>
                  <Select
                    items={templateItems}
                    value={values.templateId ?? BLANK_TEMPLATE_VALUE}
                    disabled={isSaving}
                    onValueChange={(value) => {
                      const template = templates.find((item) => item.id === value) ?? null;
                      setValues((current) => applyProjectTemplate(current, template));
                      setErrors({});
                    }}
                  >
                    <SelectTrigger id={templateId}>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {templateItems.map((item) => (
                        <SelectItem key={item.value} value={item.value} label={item.label}>
                          {item.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {values.templateId ? (
                    <FieldDescription>
                      <FormattedMessage {...projectDialogMessages.templateHint} />
                    </FieldDescription>
                  ) : null}
                </Field>
              ) : null}
              <Field density="compact">
                <FieldLabel htmlFor={nameId}>
                  <FormattedMessage {...projectDialogMessages.nameLabel} />
                </FieldLabel>
                <Input
                  id={nameId}
                  value={values.name}
                  onChange={(event) => {
                    setValues((current) => ({ ...current, name: event.target.value }));
                  }}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={nameCountId}
                  disabled={isSaving}
                  placeholder={intl.formatMessage(projectDialogMessages.namePlaceholder)}
                />
                <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                  <FieldError errors={errors.name ? [{ message: errors.name }] : undefined} />
                  <Box
                    tagName="span"
                    id={nameCountId}
                    pushToEnd
                    textNumeric="tabular"
                    textSize="xxsmall"
                    textWeight="medium"
                    textTone="subtle"
                  >
                    {intl.formatMessage(projectDialogMessages.characterCount, {
                      current: values.name.length,
                      max: 200,
                    })}
                  </Box>
                </Row>
              </Field>

              {showLocaleFields ? (
                <>
                  <ProjectSourceLocalePicker
                    value={values.sourceLocale}
                    onChange={(sourceLocale) => {
                      setValues((current) => ({ ...current, sourceLocale }));
                    }}
                    disabled={isSaving}
                    error={errors.sourceLocale}
                  />
                  <ProjectTargetLocalesPicker
                    value={values.targetLocales}
                    sourceLocale={values.sourceLocale}
                    onChange={(targetLocales) => {
                      setValues((current) => ({ ...current, targetLocales }));
                    }}
                    disabled={isSaving}
                    error={errors.targetLocales}
                  />
                </>
              ) : null}

              {projectSource === "native" ? (
                <Field density="compact">
                  <FieldLabel htmlFor={dueDateId}>
                    <FormattedMessage {...projectDialogMessages.dueDateLabel} />
                  </FieldLabel>
                  <DateInput
                    id={dueDateId}
                    value={values.dueAt ? calendarDay(values.dueAt, timeZone) : ""}
                    min={FIRST_DUE_DAY}
                    disabled={isSaving}
                    onValueChange={(day) => {
                      setValues((current) => ({
                        ...current,
                        dueAt: day ? endOfCalendarDay(day, timeZone) : null,
                      }));
                    }}
                  />
                  <FieldDescription>
                    <FormattedMessage {...projectDialogMessages.dueDateHint} />
                  </FieldDescription>
                </Field>
              ) : null}

              {values.copyFromProjectId && canCopyAccess ? (
                <Field orientation="horizontal">
                  <Checkbox
                    id={copyAccessId}
                    checked={values.copyAccess ?? false}
                    disabled={isSaving}
                    onCheckedChange={(checked) => {
                      setValues((current) => ({ ...current, copyAccess: checked === true }));
                    }}
                  />
                  <FieldLabel htmlFor={copyAccessId}>
                    <FormattedMessage {...projectDialogMessages.copyAccessLabel} />
                  </FieldLabel>
                </Field>
              ) : null}

              <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
                <CollapsibleTrigger
                  render={
                    <Button
                      type="button"
                      variant="quiet"
                      size="sm"
                      width="full"
                      align="between"
                      className="h-9 font-medium hover:bg-accent-muted"
                    >
                      <FormattedMessage {...projectDialogMessages.settings} />
                      <CaretDownIcon
                        className={cn(
                          "size-4 shrink-0 transition-transform",
                          settingsOpen && "rotate-180",
                        )}
                      />
                    </Button>
                  }
                />
                <CollapsibleContent paddingTop="1u">
                  <Field density="compact">
                    <FieldLabel htmlFor={descriptionId}>
                      <FormattedMessage {...projectDialogMessages.descriptionLabel} />
                    </FieldLabel>
                    <Textarea
                      id={descriptionId}
                      value={values.description}
                      onChange={(event) => {
                        setValues((current) => ({ ...current, description: event.target.value }));
                      }}
                      aria-invalid={Boolean(errors.description)}
                      aria-describedby={descriptionCountId}
                      disabled={isSaving}
                      placeholder={intl.formatMessage(projectDialogMessages.descriptionPlaceholder)}
                      minHeight="medium"
                    />
                    <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                      <FieldError
                        errors={errors.description ? [{ message: errors.description }] : undefined}
                      />
                      <Box
                        tagName="span"
                        id={descriptionCountId}
                        pushToEnd
                        textNumeric="tabular"
                        textSize="xxsmall"
                        textWeight="medium"
                        textTone="subtle"
                      >
                        {intl.formatMessage(projectDialogMessages.characterCount, {
                          current: values.description.length,
                          max: 10_000,
                        })}
                      </Box>
                    </Row>
                  </Field>
                </CollapsibleContent>
              </Collapsible>
            </Box>
          </ScrollArea>
          <DialogFooter inset="standard" divider>
            <Button type="button" variant="outline" disabled={isSaving} onClick={requestClose}>
              <FormattedMessage {...projectDialogMessages.cancel} />
            </Button>
            <Button
              type="submit"
              pending={isSaving}
              pendingLabel={<FormattedMessage {...projectDialogMessages.saving} />}
            >
              <FloppyDiskIcon data-icon="inline-start" />
              <FormattedMessage {...projectDialogMessages.saveProject} />
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <ConfirmDialog
        open={confirmDiscardOpen}
        onOpenChange={setConfirmDiscardOpen}
        title={<FormattedMessage {...projectDialogMessages.discardTitle} />}
        description={<FormattedMessage {...projectDialogMessages.discardDescription} />}
        cancelLabel={<FormattedMessage {...projectDialogMessages.keepEditing} />}
        confirmLabel={<FormattedMessage {...projectDialogMessages.discard} />}
        icon={TrashIcon}
        destructive
        onConfirm={discardChanges}
      />
    </Dialog>
  );
}
