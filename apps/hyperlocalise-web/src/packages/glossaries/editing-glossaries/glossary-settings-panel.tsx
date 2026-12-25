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
import { useDoneMark } from "@/components/ui/done-mark";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { useFailureNotice } from "@/components/ui/failure-notice";
import { RemovableChip } from "@/components/ui/removable-chip";
import { Rows } from "@/components/ui/layout/rows";
import { useId, useState, type ReactNode } from "react";
import { PlusIcon, WarningIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Row } from "@/components/ui/layout/row";
import { Box } from "@/components/ui/layout/box";
import { Section } from "@/components/ui/section";
import { Separator } from "@/components/ui/separator";
import { Text } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
import { List, ListItem } from "@/components/ui/list";
import { Language, LanguageFlag } from "@/components/ui/language";
import { LockedNote } from "@/components/ui/locked";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";

import { projectPriorityLabel } from "./glossary-projects-dialog";
import type { GlossaryProject } from "./glossary-project";
import { glossaryProjectsDialogMessages as projectMessages } from "./glossary-projects-dialog.messages";
import { glossarySettingsPanelMessages as messages } from "./glossary-settings-panel.messages";

export type GlossarySettings = {
  defaultIncludeWordForms: boolean;
  defaultCaseSensitive: boolean;
  requiredLocales: string[];
  allowProposals: boolean;
};

/** Matching defaults, required languages, proposals and project priority of a glossary. */
export function GlossarySettingsPanel({
  glossaryId,
  sourceLocale,
  locales,
  settings: savedSettings,
  canManage,
  missingRequiredLocaleCount,
  projects,
  onSave,
  onManageProjects,
}: {
  glossaryId: string;
  sourceLocale: string;
  /** The languages the glossary has terms in, offered first as required ones. */
  locales: readonly string[];
  settings: GlossarySettings;
  canManage: boolean;
  /** How many concepts miss a required language. */
  missingRequiredLocaleCount: number;
  projects: readonly GlossaryProject[];
  /**
   * Resolves once `settings` has the new value, so a switch keeps showing it. Rejects when it can't
   * be saved, with the reason.
   */
  onSave: (changes: Partial<GlossarySettings>) => Promise<void>;
  onManageProjects: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  /** Marks the settings that were just saved, by their key. */
  const saved = useDoneMark();
  /** What was changed last. A failed change stays here to say where it failed. */
  const [changes, setChanges] = useState<Partial<GlossarySettings>>({});
  const [saving, setSaving] = useState(false);

  const save = async (newChanges: Partial<GlossarySettings>) => {
    failure.clear();
    setChanges(newChanges);
    setSaving(true);
    try {
      await onSave(newChanges);
      saved.show(intl.formatMessage(doneMarkMessages.saved), Object.keys(newChanges));
    } catch (error) {
      failure.show(intl.formatMessage(messages.saveFailed), error);
    } finally {
      setSaving(false);
    }
  };
  // Show the change while it saves; a failure falls back to the stored value.
  const settings = { ...savedSettings, ...(saving ? changes : {}) };
  const disabled = saving;
  /** The notice, in the place of the setting that was not saved. */
  const failureOf = (setting: keyof GlossarySettings) =>
    setting in changes ? failure.notice : null;
  const languageName = (locale: string) => formatLocaleDisplayName(intl, locale);

  return (
    <Box maxWidth="article">
      <ViewOnlyFields when={!canManage}>
        <Rows spacing="4u">
          {canManage ? null : (
            <LockedNote kind="viewOnly">
              <FormattedMessage {...messages.viewOnly} />
            </LockedNote>
          )}
          <Section
            title={<FormattedMessage {...messages.matchingTitle} />}
            description={<FormattedMessage {...messages.matchingDescription} />}
          >
            <SettingSwitch
              label={messages.wordForms}
              help={messages.wordFormsHelp}
              checked={settings.defaultIncludeWordForms}
              disabled={disabled}
              onChange={(defaultIncludeWordForms) => void save({ defaultIncludeWordForms })}
              mark={saved.markAt("defaultIncludeWordForms")}
              failure={failureOf("defaultIncludeWordForms")}
            />
            <SettingSwitch
              label={messages.caseSensitive}
              help={messages.caseSensitiveHelp}
              checked={settings.defaultCaseSensitive}
              disabled={disabled}
              onChange={(defaultCaseSensitive) => void save({ defaultCaseSensitive })}
              mark={saved.markAt("defaultCaseSensitive")}
              failure={failureOf("defaultCaseSensitive")}
            />
          </Section>
          <Separator />
          <Section
            title={<FormattedMessage {...messages.requiredTitle} />}
            description={<FormattedMessage {...messages.requiredDescription} />}
          >
            <Row spacing="1u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
              {settings.requiredLocales.length === 0 ? (
                <Text tagName="span" size="small" tone="subtle">
                  <FormattedMessage {...messages.requiredEmpty} />
                </Text>
              ) : null}
              {settings.requiredLocales.map((locale) => (
                <RemovableChip
                  key={locale}
                  tone="neutral"
                  disabled={disabled}
                  icon={<LanguageFlag locale={locale} />}
                  removeLabel={intl.formatMessage(messages.removeLanguage, {
                    language: languageName(locale),
                  })}
                  onRemove={
                    canManage
                      ? () =>
                          void save({
                            requiredLocales: settings.requiredLocales.filter(
                              (item) => item !== locale,
                            ),
                          })
                      : undefined
                  }
                >
                  {formatLocaleDisplayName(intl, locale)}
                </RemovableChip>
              ))}
              {canManage ? (
                <AddLanguageMenu
                  disabled={disabled}
                  locales={[
                    ...new Set([
                      ...locales,
                      ...projects.flatMap((project) => project.targetLocales),
                      ...COMMON_LOCALES,
                    ]),
                  ].filter(
                    (locale) =>
                      locale !== sourceLocale && !settings.requiredLocales.includes(locale),
                  )}
                  onAdd={(locale) =>
                    void save({ requiredLocales: [...settings.requiredLocales, locale] })
                  }
                />
              ) : null}
              {saved.markAt("requiredLocales")}
            </Row>
            {failureOf("requiredLocales")}
            {missingRequiredLocaleCount > 0 ? (
              <Row
                tagName="p"
                spacing="1u"
                alignY="center"
                textSize="small"
                textTone="warn"
                width="auto"
              >
                <WarningIcon aria-hidden weight="duotone" className="size-4 shrink-0" />
                <FormattedMessage
                  {...messages.missing}
                  values={{ count: missingRequiredLocaleCount }}
                />
              </Row>
            ) : null}
          </Section>
          <Separator />
          <Section title={<FormattedMessage {...messages.proposalsTitle} />}>
            <SettingSwitch
              label={messages.allowProposals}
              help={messages.allowProposalsHelp}
              checked={settings.allowProposals}
              disabled={disabled}
              onChange={(allowProposals) => void save({ allowProposals })}
              mark={saved.markAt("allowProposals")}
              failure={failureOf("allowProposals")}
            />
          </Section>
          <Separator />
          <Section
            title={<FormattedMessage {...messages.priorityTitle} />}
            description={<FormattedMessage {...messages.priorityDescription} />}
          >
            {projects.length > 0 ? (
              <List variant="divided" density="compact" frame="outline" size="small">
                {projects.map((project) => (
                  <ListItem key={project.projectId}>
                    <Row spacing="1.5u" alignX="spaceBetween" alignY="center">
                      <Text tagName="span" minWidth="0" lineClamp={1} size="inherit">
                        {project.projectName}
                      </Text>
                      <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
                        {projectPriorityLabel(project.glossaries, glossaryId, intl)}
                      </Text>
                    </Row>
                  </ListItem>
                ))}
              </List>
            ) : (
              <Text size="small" tone="subtle">
                <FormattedMessage {...projectMessages.empty} />
              </Text>
            )}
            {canManage ? (
              <Button type="button" variant="link" width="content" onClick={onManageProjects}>
                <FormattedMessage {...projectMessages.manage} />
              </Button>
            ) : null}
          </Section>
        </Rows>
      </ViewOnlyFields>
    </Box>
  );
}

function SettingSwitch({
  label,
  help,
  checked,
  disabled,
  onChange,
  mark,
  failure,
}: {
  label: MessageDescriptor;
  help: MessageDescriptor;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  mark?: ReactNode;
  failure?: ReactNode;
}) {
  const id = useId();
  return (
    <Rows spacing="1u">
      <Row spacing="3u" alignX="spaceBetween" alignY="start" width="auto">
        <Box display="grid" spacing="0.25u">
          <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
            <FormattedMessage {...label} />
          </label>
          <Text id={`${id}-help`} size="small" wrapStyle="pretty" tone="subtle">
            <FormattedMessage {...help} />
          </Text>
        </Box>
        <Row spacing="1u" alignY="center" width="auto">
          {mark}
          <Switch
            id={id}
            aria-labelledby={`${id}-label`}
            aria-describedby={`${id}-help`}
            checked={checked}
            disabled={disabled}
            onCheckedChange={onChange}
          />
        </Row>
      </Row>
      {failure}
    </Rows>
  );
}

function AddLanguageMenu({
  locales,
  disabled,
  onAdd,
}: {
  locales: string[];
  disabled: boolean;
  onAdd: (locale: string) => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        disabled={disabled}
        render={<Button type="button" variant="outline" size="xs" shape="pill" />}
      >
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...messages.addLanguage} />
      </PopoverTrigger>
      <PopoverContent align="start" padding="0">
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchLanguages)} />
          <CommandList aria-label={intl.formatMessage(messages.addLanguage)}>
            <CommandGroup>
              <CommandItems
                items={locales}
                search={(locale) => ({
                  label: formatLocaleDisplayName(intl, locale),
                  keywords: [locale],
                })}
              >
                {(locale) => {
                  return (
                    <CommandItem
                      key={locale}
                      value={locale}
                      onSelect={() => {
                        setOpen(false);
                        onAdd(locale);
                      }}
                    >
                      <Language locale={locale} />
                    </CommandItem>
                  );
                }}
              </CommandItems>
            </CommandGroup>
          </CommandList>
          <CommandEmpty>
            <FormattedMessage {...messages.noLanguages} />
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
