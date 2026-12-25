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
import { useMutation, useQueryClient } from "@tanstack/react-query";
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
import type { GlossaryRecord } from "@/lib/glossary/glossary-api.schema";
import type { GlossaryProject, GlossaryUpdateBody } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
import { List, ListItem } from "@/components/ui/list";
import { Language, LanguageFlag } from "@/components/ui/language";

import { projectPriorityLabel } from "./glossary-projects-dialog";
import { glossaryProjectsDialogMessages as projectMessages } from "./glossary-projects-dialog.messages";
import { glossarySettingsTabMessages as messages } from "./glossary-settings-tab.messages";
import { invalidateGlossaryContents } from "./invalidate-glossary";

/** Matching defaults, required languages, proposals and project priority of a glossary. */
export function GlossarySettingsTab({
  organizationSlug,
  glossary,
  canManage,
  missingRequiredLocaleCount,
  projects,
  onManageProjects,
}: {
  organizationSlug: string;
  glossary: GlossaryRecord;
  canManage: boolean;
  missingRequiredLocaleCount: number;
  projects: GlossaryProject[];
  onManageProjects: () => void;
}) {
  const intl = useIntl();
  const failure = useFailureNotice();
  /** Marks the settings that were just saved, by their key. */
  const saved = useDoneMark();
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();

  const update = useMutation({
    onMutate: failure.clear,
    mutationFn: (body: GlossaryUpdateBody) =>
      goSvcClient.glossary.update(organizationSlug, glossary.id, body),
    onError: (error) => {
      const title = intl.formatMessage(messages.saveFailed);
      failure.show(title, goSvcErrorMessage(error, title));
    },
    // Awaited, so a switch shows its new value until the saved one has loaded.
    onSettled: async (_, error, body) => {
      await invalidateGlossaryContents(queryClient, organizationSlug, glossary.id);
      if (!error) saved.show(intl.formatMessage(doneMarkMessages.saved), Object.keys(body));
    },
  });
  // Show the change while it saves; a failure falls back to the stored value.
  const settings = {
    defaultIncludeWordForms: glossary.defaultIncludeWordForms ?? true,
    defaultCaseSensitive: glossary.defaultCaseSensitive ?? false,
    requiredLocales: glossary.requiredLocales ?? [],
    allowProposals: glossary.allowProposals ?? true,
    ...(update.isPending ? update.variables : {}),
  };
  const disabled = !canManage || update.isPending;
  /** The notice, in the place of the setting that was not saved. */
  const failureOf = (setting: keyof GlossaryUpdateBody) =>
    update.variables && setting in update.variables ? failure.notice : null;
  const languageName = (locale: string) => formatLocaleDisplayName(intl, locale);

  return (
    <Box maxWidth="article">
      <Rows spacing="4u">
        {canManage ? null : (
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.readOnly} />
          </Text>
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
            onChange={(defaultIncludeWordForms) => update.mutate({ defaultIncludeWordForms })}
            mark={saved.markAt("defaultIncludeWordForms")}
            failure={failureOf("defaultIncludeWordForms")}
          />
          <SettingSwitch
            label={messages.caseSensitive}
            help={messages.caseSensitiveHelp}
            checked={settings.defaultCaseSensitive}
            disabled={disabled}
            onChange={(defaultCaseSensitive) => update.mutate({ defaultCaseSensitive })}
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
                        update.mutate({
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
                    ...glossary.languages.map((language) => language.locale),
                    ...projects.flatMap((project) => project.targetLocales),
                    ...COMMON_LOCALES,
                  ]),
                ].filter(
                  (locale) =>
                    locale !== glossary.sourceLocale && !settings.requiredLocales.includes(locale),
                )}
                onAdd={(locale) =>
                  update.mutate({ requiredLocales: [...settings.requiredLocales, locale] })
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
            onChange={(allowProposals) => update.mutate({ allowProposals })}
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
                      {projectPriorityLabel(project.glossaries ?? [], glossary.id, intl)}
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
