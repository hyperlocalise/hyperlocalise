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
import { ProjectTargetLocaleRemovalDialog } from "./project-target-locale-removal-dialog";
import type { LocalesSettingState } from "./use-locales-setting";

/** The languages of a project. They save at once, and it asks before some are removed. */
export function LocalesSettings({
  project,
  localesEditable,
  locales,
}: {
  project: Pick<ProjectListRow, "sourceLocale" | "targetLocales" | "sourceLocaleLocked">;
  /** Off for a project of a connected TMS, whose languages are changed there. */
  localesEditable: boolean;
  locales: LocalesSettingState;
}) {
  const intl = useIntl();
  const sourceLocked = project.sourceLocaleLocked === true;

  return (
    <Rows spacing="4u">
      <PageHeader
        titleVisibility="visible"
        title={<FormattedMessage {...messages.localesTitle} />}
      />
      <Rows spacing="2u">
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
                done={
                  sourceLocked ? (
                    <LockedIcon kind="viewOnly" size="sm" />
                  ) : (
                    locales.doneAt("sourceLocale")
                  )
                }
                description={
                  sourceLocked ? (
                    <FormattedMessage {...messages.sourceLocaleLockedDescription} />
                  ) : null
                }
                note={
                  locales.errors.sourceLocale ? (
                    <FieldError errors={[{ message: locales.errors.sourceLocale }]} />
                  ) : null
                }
              >
                {sourceLocked ? (
                  <Text size="small" weight="medium">
                    {locales.sourceLocale ? (
                      <Language locale={locales.sourceLocale} />
                    ) : (
                      <NoValue />
                    )}
                  </Text>
                ) : (
                  <LocaleMenu
                    name={intl.formatMessage(messages.sourceLocaleDetail)}
                    value={locales.sourceLocale || null}
                    placeholder={intl.formatMessage(messages.chooseSourceLocale)}
                    locales={COMMON_LOCALES}
                    allowOther
                    showCaret
                    disabled={locales.isSaving}
                    onValueChange={locales.changeSource}
                  />
                )}
              </SettingsItem>
              <SettingsItem
                control="select"
                label={<FormattedMessage {...messages.targetLocalesDetail} />}
                done={locales.doneAt("targetLocales")}
              >
                <LocalesMenu
                  name={intl.formatMessage(messages.targetLocalesDetail)}
                  placeholder={intl.formatMessage(messages.changeTargetLocales)}
                  action={intl.formatMessage(messages.changeTargetLocales)}
                  value={locales.targetLocales}
                  sourceLocale={locales.sourceLocale}
                  showCaret
                  disabled={locales.isSaving}
                  onValueChange={locales.changeTargets}
                  onOpenChange={(open) => {
                    if (!open) locales.finishTargets();
                  }}
                />
              </SettingsItem>
              <Box paddingBottom="2u">
                <Rows spacing="1u">
                  <Text tagName="span" size="small">
                    <LanguageList
                      locales={locales.targetLocales}
                      show="full"
                      empty={<FormattedMessage {...messages.noTargetLocales} />}
                    />
                  </Text>
                  <FieldError
                    errors={
                      locales.errors.targetLocales
                        ? [{ message: locales.errors.targetLocales }]
                        : undefined
                    }
                  />
                </Rows>
              </Box>
            </Rows>
            <ProjectTargetLocaleRemovalDialog
              removedLocales={locales.removed}
              onCancel={locales.cancelRemoval}
              onConfirm={locales.confirmRemoval}
            />
            {locales.failure}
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
      </Rows>
    </Rows>
  );
}
