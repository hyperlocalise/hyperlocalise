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
import { FormattedMessage } from "react-intl";

import { LockedNote } from "@/components/ui/locked";
import { Language, LanguageList } from "@/components/ui/language";
import { NoValue } from "@/components/ui/no-value";
import { SettingsItem } from "@/components/settings/settings-item";
import {
  ProjectSourceLocalePicker,
  ProjectTargetLocalesPicker,
} from "@/packages/projects/editing-projects/project-locale-picker";
import type { ProjectListRow } from "@/packages/projects/tracking-projects/project-list";

import { projectSettingsPageContentMessages as messages } from "./project-settings.messages";
import type { ProjectSettingsSectionProps } from "./project-settings-section";
import { ProjectTargetLocaleRemovalDialog } from "./project-target-locale-removal-dialog";
import { SectionSave } from "./saving-sections/section-save";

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
  return (
    <Rows spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.localesTitle} />}
        description={
          localesEditable ? <FormattedMessage {...messages.localesEditableDescription} /> : null
        }
      />
      <form onSubmit={onSubmit} className="grid gap-4">
        {localesEditable ? null : (
          <LockedNote kind="viewOnly">
            <FormattedMessage {...messages.localesReadOnlyDescription} />
          </LockedNote>
        )}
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
          <Rows spacing="0">
            <SettingsItem
              control="select"
              label={<FormattedMessage {...messages.sourceLocaleDetail} />}
            >
              {project.sourceLocale ? <Language locale={project.sourceLocale} /> : <NoValue />}
            </SettingsItem>
            <SettingsItem
              control="select"
              label={<FormattedMessage {...messages.targetLocalesDetail} />}
            >
              {project.targetLocales?.length > 0 ? (
                <LanguageList locales={project.targetLocales} limit={4} />
              ) : (
                <NoValue />
              )}
            </SettingsItem>
          </Rows>
        )}
      </form>
    </Rows>
  );
}
