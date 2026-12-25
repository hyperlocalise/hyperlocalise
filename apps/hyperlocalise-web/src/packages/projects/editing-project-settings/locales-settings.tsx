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
import { TranslateIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Badge } from "@/components/ui/badge";
import { Language, LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { Grid } from "@/components/ui/layout/grid";
import {
  ProjectSourceLocalePicker,
  ProjectTargetLocalesPicker,
} from "@/packages/projects/editing-projects/project-locale-picker";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
import { ProjectSettingsSectionHeading } from "./project-settings-section-heading";
import type { ProjectSettingsSectionProps } from "./project-settings-section";
import { ProjectTargetLocaleRemovalDialog } from "./project-target-locale-removal-dialog";
import { SectionSave } from "./saving-sections/section-save";
import { DetailRow } from "./showing-details/detail-row";

/** The languages of a project. It asks before a save that removes some of them. */
export function LocalesSettings({
  project,
  localesEditable,
  removedLocales,
  onCancelRemoval,
  onConfirmRemoval,
  values,
  errors,
  isSaving,
  isDirty,
  done,
  failure,
  onChange,
  onSubmit,
}: ProjectSettingsSectionProps & {
  project: Pick<ProjectListRow, "sourceLocale" | "targetLocales" | "sourceLocaleLocked">;
  /** Off for a project of a connected TMS, whose languages are changed there. */
  localesEditable: boolean;
  /** Languages the save would remove; it asks while this is not empty. */
  removedLocales: readonly string[];
  onCancelRemoval: () => void;
  onConfirmRemoval: () => void;
}) {
  const intl = useIntl();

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
          icon={TranslateIcon}
          tone="spruce"
          title={<FormattedMessage {...messages.localesTitle} />}
          description={
            localesEditable ? (
              <FormattedMessage {...messages.localesEditableDescription} />
            ) : (
              <FormattedMessage {...messages.localesReadOnlyDescription} />
            )
          }
          actions={
            !localesEditable ? (
              <Badge variant="outline">
                <FormattedMessage {...messages.readOnly} />
              </Badge>
            ) : null
          }
        />
        {localesEditable ? (
          <>
            <ProjectSourceLocalePicker
              value={values.sourceLocale}
              onChange={(sourceLocale) => onChange("sourceLocale", sourceLocale)}
              disabled={isSaving || project.sourceLocaleLocked === true}
              error={errors.sourceLocale}
              description={
                project.sourceLocaleLocked ? (
                  <FormattedMessage {...messages.sourceLocaleLockedDescription} />
                ) : undefined
              }
            />
            <ProjectTargetLocalesPicker
              value={values.targetLocales}
              sourceLocale={values.sourceLocale}
              onChange={(targetLocales) => onChange("targetLocales", targetLocales)}
              disabled={isSaving}
              error={errors.targetLocales}
            />
            <ProjectTargetLocaleRemovalDialog
              removedLocales={removedLocales}
              onCancel={onCancelRemoval}
              onConfirm={onConfirmRemoval}
            />
            <SectionSave
              isSaving={isSaving}
              done={done}
              disabled={!isDirty}
              label={<FormattedMessage {...messages.saveLocalesSettings} />}
            />
            {failure}
          </>
        ) : (
          <Grid columns={{ base: 1, medium: 2 }} spacing="2u">
            <DetailRow
              label={intl.formatMessage(messages.sourceLocaleDetail)}
              value={project.sourceLocale ? <Language locale={project.sourceLocale} /> : null}
            />
            <DetailRow
              label={intl.formatMessage(messages.targetLocalesDetail)}
              value={
                project.targetLocales?.length > 0 ? (
                  <LanguageList locales={project.targetLocales} limit={4} />
                ) : null
              }
            />
          </Grid>
        )}
      </form>
    </Box>
  );
}
