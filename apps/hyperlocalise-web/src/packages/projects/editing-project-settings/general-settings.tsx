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
import { GearIcon } from "@phosphor-icons/react";
import { FormattedMessage } from "react-intl";

import { LockedIcon, LockedNote } from "@/components/ui/locked";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";
import { Text } from "@/components/ui/typography";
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
        {metadataEditable ? null : (
          <LockedNote
            kind="viewOnly"
            title={<FormattedMessage {...messages.nameAndDescriptionViewOnly} />}
          >
            <FormattedMessage {...messages.changeInTms} />
          </LockedNote>
        )}
        <Field density="compact">
          <FieldLabel htmlFor="project-name">
            <FormattedMessage {...messages.nameLabel} />
            {metadataEditable ? null : <LockedIcon kind="viewOnly" size="sm" />}
          </FieldLabel>
          <Row spacing="1u" alignY="center" width="auto">
            {icon}
            {metadataEditable ? (
              <Input
                id="project-name"
                value={values.name}
                disabled={isSaving}
                onChange={(event) => onChange("name", event.target.value)}
                aria-invalid={Boolean(errors.name)}
              />
            ) : (
              <Text size="small" weight="medium" wrapStyle="pretty">
                {values.name}
              </Text>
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
            {metadataEditable ? null : <LockedIcon kind="viewOnly" size="sm" />}
          </FieldLabel>
          {metadataEditable ? (
            <Textarea
              id="project-description"
              value={values.description}
              disabled={isSaving}
              onChange={(event) => onChange("description", event.target.value)}
              aria-invalid={Boolean(errors.description)}
              minHeight="medium"
            />
          ) : (
            <Text size="small" weight="medium" wrapStyle="pretty">
              {values.description}
            </Text>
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
