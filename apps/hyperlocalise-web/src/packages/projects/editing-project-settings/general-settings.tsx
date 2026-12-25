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
import { LockedIcon, LockedMark, LockedNote, OnOff, PlainValue } from "@/components/ui/locked";
import type { ReactNode } from "react";
import { GearIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Textarea } from "@/components/ui/textarea";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import type { ProjectSettingsSectionProps } from "./project-settings-section";
import { SectionSave } from "./saving-sections/section-save";

/** A project's name, icon, identifier and description. */
export function GeneralSettings({
  metadataEditable,
  icon,
  iconFailure,
  values,
  errors,
  isSaving,
  isDirty,
  done,
  failure,
  onChange,
  onSubmit,
}: ProjectSettingsSectionProps & {
  /** Off for a project of a connected TMS, whose name is changed there. */
  metadataEditable: boolean;
  /** The project's icon beside its name, or the button that changes it. */
  icon: ReactNode;
  iconFailure: ReactNode;
}) {
  return (
    <Box
      tagName="section"
      display="grid"
      spacing="2u"
      borderRadius="medium"
      border="standard"
      background="muted"
      padding="2u"
    >
      <form onSubmit={onSubmit} className="grid gap-4">
        <ProjectSettingsSectionHeading
          icon={GearIcon}
          tone="dew"
          title={<FormattedMessage {...messages.generalTitle} />}
          description={<FormattedMessage {...messages.generalDescription} />}
        />
        {!metadataEditable ? (
          <LockedNote kind="view-only" title="Name and description are view only.">
            They come from Crowdin. Change them there, and they update here.
          </LockedNote>
        ) : null}
        <Field density="compact">
          <FieldLabel htmlFor="project-name">
            <FormattedMessage {...messages.nameLabel} />
            {!metadataEditable ? <LockedIcon kind="view-only" className="size-3.5" /> : null}
          </FieldLabel>
          <Row spacing="1u" alignY="center" width="auto">
            {icon}
            {!metadataEditable ? <PlainValue>{values.name}</PlainValue> : (
            <Input
              id="project-name"
              value={values.name}
              disabled={isSaving || !metadataEditable}
              onChange={(event) => onChange("name", event.target.value)}
              aria-invalid={Boolean(errors.name)}
            />
            )}
          </Row>
          <FieldError errors={errors.name ? [{ message: errors.name }] : undefined} />
          {iconFailure}
        </Field>
        <Field density="compact">
          <FieldLabel htmlFor="project-identifier">
            <FormattedMessage {...messages.identifierLabel} />
          </FieldLabel>
          <Input
            id="project-identifier"
            value={values.identifier}
            disabled={isSaving}
            font="mono"
            onChange={(event) => onChange("identifier", event.target.value.toUpperCase())}
            aria-invalid={Boolean(errors.identifier)}
          />
          <FieldDescription>
            <FormattedMessage {...messages.identifierHelp} />
          </FieldDescription>
          <FieldError errors={errors.identifier ? [{ message: errors.identifier }] : undefined} />
        </Field>
        <Field density="compact">
          <FieldLabel htmlFor="project-description">
            <FormattedMessage {...messages.descriptionLabel} />
            {!metadataEditable ? <LockedIcon kind="view-only" className="size-3.5" /> : null}
          </FieldLabel>
          {!metadataEditable ? <PlainValue>{values.description}</PlainValue> : (
          <Textarea
            id="project-description"
            value={values.description}
            disabled={isSaving || !metadataEditable}
            onChange={(event) => onChange("description", event.target.value)}
            aria-invalid={Boolean(errors.description)}
            minHeight="medium"
          />
          )}
          <FieldDescription>
            <FormattedMessage {...messages.descriptionHelp} />
          </FieldDescription>
          <FieldError errors={errors.description ? [{ message: errors.description }] : undefined} />
        </Field>
        <SectionSave
          isSaving={isSaving}
          done={done}
          disabled={!isDirty}
          label={<FormattedMessage {...messages.saveGeneralSettings} />}
        />
        {failure}
      </form>
    </Box>
  );
}
