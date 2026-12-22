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
import { type FormEvent, useEffect, useId, useState } from "react";
import { CaretDownIcon, FloppyDiskIcon, TrashIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Spinner } from "@/components/ui/spinner";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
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

export function ProjectDialog({
  open,
  title,
  description,
  mode,
  projectSource = "native",
  initialValues,
  templates = [],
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

  useEffect(() => {
    if (open) {
      setValues(initialValues);
      setErrors({});
      setConfirmDiscardOpen(false);
      setSettingsOpen(Boolean(initialValues.description.trim()));
    }
  }, [initialValues, open]);

  const showLocaleFields = projectFormRequiresLocales(mode, projectSource);
  const showTemplatePicker = mode === "create" && templates.length > 0;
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
          <Box
            display="grid"
            minHeight="0"
            flexSize="grow"
            spacing="2u"
            overflow="scrollY"
            paddingX="3u"
            paddingY="2u"
          >
            {showTemplatePicker ? (
              <Field className="gap-1.5">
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
            <Field className="gap-1.5">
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
                className="border-border bg-muted text-foreground placeholder:text-muted-foreground"
              />
              <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                <FieldError errors={errors.name ? [{ message: errors.name }] : undefined} />
                <span
                  id={nameCountId}
                  className="ms-auto tabular-nums text-2xs font-medium text-muted-foreground"
                >
                  {intl.formatMessage(projectDialogMessages.characterCount, {
                    current: values.name.length,
                    max: 200,
                  })}
                </span>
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

            <Collapsible open={settingsOpen} onOpenChange={setSettingsOpen}>
              <CollapsibleTrigger
                render={
                  <Button
                    type="button"
                    variant="quiet"
                    size="sm"
                    width="full"
                    align="between"
                    className="h-9 font-medium hover:bg-muted"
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
              <CollapsibleContent className="pt-2">
                <Field className="gap-1.5">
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
                    className="min-h-20 border-border bg-muted text-foreground placeholder:text-muted-foreground"
                  />
                  <Row spacing="1u" alignX="spaceBetween" alignY="center" width="auto">
                    <FieldError
                      errors={errors.description ? [{ message: errors.description }] : undefined}
                    />
                    <span
                      id={descriptionCountId}
                      className="ms-auto tabular-nums text-2xs font-medium text-muted-foreground"
                    >
                      {intl.formatMessage(projectDialogMessages.characterCount, {
                        current: values.description.length,
                        max: 10_000,
                      })}
                    </span>
                  </Row>
                </Field>
              </CollapsibleContent>
            </Collapsible>
          </Box>
          <DialogFooter inset="standard" divider>
            <Button type="button" variant="outline" disabled={isSaving} onClick={requestClose}>
              <FormattedMessage {...projectDialogMessages.cancel} />
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? <Spinner /> : <FloppyDiskIcon />}
              {isSaving ? (
                <FormattedMessage {...projectDialogMessages.saving} />
              ) : (
                <FormattedMessage {...projectDialogMessages.saveProject} />
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
      <AlertDialog open={confirmDiscardOpen} onOpenChange={setConfirmDiscardOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              <FormattedMessage {...projectDialogMessages.discardTitle} />
            </AlertDialogTitle>
            <AlertDialogDescription>
              <FormattedMessage {...projectDialogMessages.discardDescription} />
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>
              <FormattedMessage {...projectDialogMessages.keepEditing} />
            </AlertDialogCancel>
            <Button type="button" variant="destructive" onClick={discardChanges}>
              <TrashIcon data-icon="inline-start" />
              <FormattedMessage {...projectDialogMessages.discard} />
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Dialog>
  );
}
