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
import { FloppyDiskIcon, HandshakeIcon, PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { TeamsIcon } from "@/components/ui/app-icons";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { FormDialog, FormDialogName } from "@/components/ui/form-dialog";
import { Input } from "@/components/ui/input";
import { PropertyMenu } from "@/components/ui/property-menu";

import { teamDialogMessages as messages } from "./team-dialog.messages";
import {
  createEmptyTeamForm,
  suggestTeamSlug,
  teamFormHasErrors,
  validateTeamForm,
  type TeamFormErrors,
  type TeamFormValues,
} from "./team-form";

export function TeamDialog({
  open,
  mode,
  title,
  description,
  initialValues,
  isSaving,
  failure,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  mode: "create" | "edit";
  title: string;
  description: string;
  initialValues?: TeamFormValues;
  isSaving: boolean;
  /** Why the last save didn't work. */
  failure?: ReactNode;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: TeamFormValues) => void;
}) {
  const intl = useIntl();
  const [values, setValues] = useState<TeamFormValues>(initialValues ?? createEmptyTeamForm());
  const [errors, setErrors] = useState<TeamFormErrors>({});
  const [slugTouched, setSlugTouched] = useState(false);
  const slugId = useId();

  useEffect(() => {
    if (open) {
      setValues(initialValues ?? createEmptyTeamForm());
      setErrors({});
      setSlugTouched(mode === "edit");
    }
  }, [initialValues, mode, open]);

  function handleSubmit() {
    const nextErrors = validateTeamForm(values, mode, { intl });
    setErrors(nextErrors);

    if (teamFormHasErrors(nextErrors)) {
      return;
    }

    onSubmit(values);
  }

  function changeName(name: string) {
    setValues((current) => ({
      ...current,
      name,
      slug: mode === "create" && !slugTouched ? suggestTeamSlug(name) : current.slug,
    }));
  }

  return (
    <FormDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (nextOpen || !isSaving) onOpenChange(nextOpen);
      }}
      title={title}
      description={description}
      submitLabel={
        <FormattedMessage {...(mode === "create" ? messages.createTeam : messages.saveChanges)} />
      }
      submitIcon={
        mode === "create" ? (
          <PlusIcon data-icon="inline-start" />
        ) : (
          <FloppyDiskIcon data-icon="inline-start" />
        )
      }
      pending={isSaving}
      failure={failure}
      onSubmit={handleSubmit}
      warning={
        mode === "create" && values.isVendor ? (
          <FormattedMessage {...messages.vendorWarning} />
        ) : undefined
      }
      properties={
        mode === "create" ? (
          <PropertyMenu
            name={intl.formatMessage(messages.typeLabel)}
            icon={values.isVendor ? <HandshakeIcon /> : <TeamsIcon />}
            value={intl.formatMessage(values.isVendor ? messages.vendorTeam : messages.ownTeam)}
            searchPlaceholder={intl.formatMessage(messages.typeSearch)}
            disabled={isSaving}
            groups={[
              {
                id: "types",
                options: [
                  {
                    value: "own",
                    label: intl.formatMessage(messages.ownTeam),
                    icon: <TeamsIcon />,
                    detail: intl.formatMessage(messages.ownTeamDetail),
                    checked: !values.isVendor,
                    onSelect: () => setValues((current) => ({ ...current, isVendor: false })),
                  },
                  {
                    value: "vendor",
                    label: intl.formatMessage(messages.vendorTeam),
                    icon: <HandshakeIcon />,
                    detail: intl.formatMessage(messages.vendorTeamDetail),
                    checked: values.isVendor === true,
                    onSelect: () => setValues((current) => ({ ...current, isVendor: true })),
                  },
                ],
              },
            ]}
          />
        ) : undefined
      }
    >
      <FormDialogName
        label={intl.formatMessage(messages.nameLabel)}
        placeholder={intl.formatMessage(messages.namePlaceholder)}
        value={values.name}
        error={errors.name}
        disabled={isSaving}
        onValueChange={changeName}
      />
      <Field density="compact">
        <FieldLabel htmlFor={slugId}>
          <FormattedMessage {...messages.slugLabel} />
        </FieldLabel>
        <Input
          id={slugId}
          value={values.slug}
          font="mono"
          onChange={(event) => {
            setSlugTouched(true);
            setValues((current) => ({ ...current, slug: event.target.value }));
          }}
          aria-invalid={Boolean(errors.slug)}
          disabled={isSaving}
          placeholder={intl.formatMessage(messages.slugPlaceholder)}
        />
        <FieldDescription>
          <FormattedMessage {...messages.slugDescription} />
        </FieldDescription>
        <FieldError errors={errors.slug ? [{ message: errors.slug }] : undefined} />
      </Field>
    </FormDialog>
  );
}
