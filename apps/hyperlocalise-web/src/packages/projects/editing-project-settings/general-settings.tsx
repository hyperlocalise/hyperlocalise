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
import { PageHeader } from "@/components/ui/page-header";
import { Rows } from "@/components/ui/layout/rows";
import { SettingsSection } from "@/components/settings/settings-section";
import { SettingsItem } from "@/components/settings/settings-item";
import { NoValue } from "@/components/ui/no-value";
import type { ReactNode } from "react";
import { FormattedMessage } from "react-intl";

import { LockedIcon, LockedNote } from "@/components/ui/locked";
import { FieldError } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import { Textarea } from "@/components/ui/textarea";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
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
    <Rows spacing="4u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.generalTitle} />}
        description={<FormattedMessage {...messages.generalDescription} />}
      />
      <form onSubmit={onSubmit}>
        <SettingsSection title={<FormattedMessage {...messages.projectDetailsTitle} />}>
          {metadataEditable ? null : (
            <Box paddingBottom="2u">
              <LockedNote
                kind="viewOnly"
                title={<FormattedMessage {...messages.nameAndDescriptionViewOnly} />}
              >
                <FormattedMessage {...messages.changeInTms} />
              </LockedNote>
            </Box>
          )}
          <SettingsItem
            control="field"
            htmlFor={metadataEditable ? "project-name" : undefined}
            label={<FormattedMessage {...messages.nameLabel} />}
            done={metadataEditable ? null : <LockedIcon kind="viewOnly" size="sm" />}
            note={
              errors.name || iconFailure ? (
                <Rows spacing="1u">
                  <FieldError errors={errors.name ? [{ message: errors.name }] : undefined} />
                  {iconFailure}
                </Rows>
              ) : null
            }
          >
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
          </SettingsItem>
          <SettingsItem
            control="field"
            htmlFor="project-identifier"
            label={<FormattedMessage {...messages.identifierLabel} />}
            description={<FormattedMessage {...messages.identifierHelp} />}
            note={
              errors.identifier ? <FieldError errors={[{ message: errors.identifier }]} /> : null
            }
          >
            <Input
              id="project-identifier"
              value={values.identifier}
              disabled={isSaving}
              font="mono"
              onChange={(event) => onChange("identifier", event.target.value.toUpperCase())}
              aria-invalid={Boolean(errors.identifier)}
            />
          </SettingsItem>
          <SettingsItem
            control="below"
            htmlFor={metadataEditable ? "project-description" : undefined}
            label={<FormattedMessage {...messages.descriptionLabel} />}
            done={metadataEditable ? null : <LockedIcon kind="viewOnly" size="sm" />}
            description={<FormattedMessage {...messages.descriptionHelp} />}
            note={
              errors.description ? <FieldError errors={[{ message: errors.description }]} /> : null
            }
          >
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
                {values.description || <NoValue />}
              </Text>
            )}
          </SettingsItem>
          <SectionSave
            isSaving={isSaving}
            done={done}
            disabled={!isDirty}
            label={<FormattedMessage {...messages.saveGeneralSettings} />}
          />
          {failure ? <Box paddingTop="2u">{failure}</Box> : null}
        </SettingsSection>
      </form>
    </Rows>
  );
}
