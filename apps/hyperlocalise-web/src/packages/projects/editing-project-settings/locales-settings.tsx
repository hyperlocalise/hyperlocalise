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
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { LocalesMenu } from "@/components/locale-menu/locales-menu";
import { FieldError } from "@/components/ui/field";
import { LockedIcon, LockedNote } from "@/components/ui/locked";
import { Language, LanguageList } from "@/components/ui/language";
import { NoValue } from "@/components/ui/no-value";
import { SettingsItem } from "@/components/settings/settings-item";
import { Text } from "@/components/ui/typography";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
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
  const intl = useIntl();
  const sourceLocked = project.sourceLocaleLocked === true;

  function changeSourceLocale(sourceLocale: string) {
    onChange("sourceLocale", sourceLocale);
    // Nothing is translated into its own locale.
    const targets = values.targetLocales.filter(
      (locale) => locale.toLowerCase() !== sourceLocale.toLowerCase(),
    );
    if (targets.length !== values.targetLocales.length) onChange("targetLocales", targets);
  }

  return (
    <Rows spacing="3u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.localesTitle} />}
      />
      <form onSubmit={onSubmit} className="grid gap-4">
        {localesEditable ? null : (
          <LockedNote kind="viewOnly">
            <FormattedMessage {...messages.localesReadOnlyDescription} />
          </LockedNote>
        )}
        {localesEditable ? (
          <>
            <Rows spacing="0">
              <SettingsItem
                control="select"
                label={<FormattedMessage {...messages.sourceLocaleDetail} />}
                done={sourceLocked ? <LockedIcon kind="viewOnly" size="sm" /> : null}
                description={
                  sourceLocked ? (
                    <FormattedMessage {...messages.sourceLocaleLockedDescription} />
                  ) : null
                }
                note={
                  errors.sourceLocale ? (
                    <FieldError errors={[{ message: errors.sourceLocale }]} />
                  ) : null
                }
              >
                {sourceLocked ? (
                  <Text size="small" weight="medium">
                    {values.sourceLocale ? <Language locale={values.sourceLocale} /> : <NoValue />}
                  </Text>
                ) : (
                  <LocaleMenu
                    name={intl.formatMessage(messages.sourceLocaleDetail)}
                    value={values.sourceLocale || null}
                    placeholder={intl.formatMessage(messages.chooseSourceLocale)}
                    locales={COMMON_LOCALES}
                    allowOther
                    showCaret
                    disabled={isSaving}
                    onValueChange={changeSourceLocale}
                  />
                )}
              </SettingsItem>
              <SettingsItem
                control="select"
                label={<FormattedMessage {...messages.targetLocalesDetail} />}
              >
                <LocalesMenu
                  name={intl.formatMessage(messages.targetLocalesDetail)}
                  placeholder={intl.formatMessage(messages.changeTargetLocales)}
                  action={intl.formatMessage(messages.changeTargetLocales)}
                  value={values.targetLocales}
                  sourceLocale={values.sourceLocale}
                  showCaret
                  disabled={isSaving}
                  onValueChange={(targetLocales) =>
                    onChange("targetLocales", targetLocales.toSorted())
                  }
                />
              </SettingsItem>
              <Box paddingBottom="2u">
                <Rows spacing="1u">
                  <Text tagName="span" size="small">
                    <LanguageList
                      locales={values.targetLocales}
                      show="full"
                      empty={<FormattedMessage {...messages.noTargetLocales} />}
                    />
                  </Text>
                  <FieldError
                    errors={errors.targetLocales ? [{ message: errors.targetLocales }] : undefined}
                  />
                </Rows>
              </Box>
            </Rows>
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
