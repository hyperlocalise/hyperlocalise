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
import { Rows } from "@/components/ui/layout/rows";
import { useId, useState, type ReactNode } from "react";
import { PlusIcon, WarningIcon, XIcon } from "@phosphor-icons/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { toast } from "sonner";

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
import { Text, Title } from "@/components/ui/typography";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type { GlossaryRecord } from "@/lib/glossary/glossary-api.schema";
import type { GlossaryProject, GlossaryUpdateBody } from "@/lib/go-svc/go-svc-client.types";
import { goSvcErrorMessage } from "@/lib/go-svc/go-svc-error";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { COMMON_LOCALES } from "@/lib/i18n/locales";
import { List, ListItem } from "@/components/ui/list";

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
  const queryClient = useQueryClient();
  const { client: goSvcClient } = useGoSvcClient();

  const update = useMutation({
    mutationFn: (body: GlossaryUpdateBody) =>
      goSvcClient.glossary.update(organizationSlug, glossary.id, body),
    onSuccess: () => toast.success(intl.formatMessage(messages.saved)),
    onError: (error) =>
      toast.error(goSvcErrorMessage(error, intl.formatMessage(messages.saveFailed))),
    // Awaited, so a switch shows its new value until the saved one has loaded.
    onSettled: () => invalidateGlossaryContents(queryClient, organizationSlug, glossary.id),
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
  const languageName = (locale: string) => formatLocaleDisplayName(intl, locale);

  return (
    <Box maxWidth="article">
      <Rows spacing="0" dividers>
        {canManage ? null : (
          <Box tagName="p" paddingBottom="2u" textSize="small" textTone="subtle">
            <FormattedMessage {...messages.readOnly} />
          </Box>
        )}
        <SettingsSection title={messages.matchingTitle} description={messages.matchingDescription}>
          <SettingSwitch
            label={messages.wordForms}
            help={messages.wordFormsHelp}
            checked={settings.defaultIncludeWordForms}
            disabled={disabled}
            onChange={(defaultIncludeWordForms) => update.mutate({ defaultIncludeWordForms })}
          />
          <SettingSwitch
            label={messages.caseSensitive}
            help={messages.caseSensitiveHelp}
            checked={settings.defaultCaseSensitive}
            disabled={disabled}
            onChange={(defaultCaseSensitive) => update.mutate({ defaultCaseSensitive })}
          />
        </SettingsSection>
        <SettingsSection title={messages.requiredTitle} description={messages.requiredDescription}>
          <Row spacing="0.75u" alignY="center" wrap="wrap" constrainChildren={false} width="auto">
            {settings.requiredLocales.length === 0 ? (
              <Text tagName="span" size="small" tone="subtle">
                <FormattedMessage {...messages.requiredEmpty} />
              </Text>
            ) : null}
            {settings.requiredLocales.map((locale) => (
              <span
                key={locale}
                className="inline-flex h-7 items-center gap-1 rounded-full border border-border bg-muted-faint ps-2.5 pe-1 text-xs font-medium"
              >
                <span className={canManage ? undefined : "pe-1.5"}>{languageName(locale)}</span>
                {canManage ? (
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-xs"
                    shape="pill"
                    className="size-5"
                    disabled={disabled}
                    aria-label={intl.formatMessage(messages.removeLanguage, {
                      language: languageName(locale),
                    })}
                    onClick={() =>
                      update.mutate({
                        requiredLocales: settings.requiredLocales.filter((item) => item !== locale),
                      })
                    }
                  >
                    <XIcon weight="bold" />
                  </Button>
                ) : null}
              </span>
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
          </Row>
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
        </SettingsSection>
        <SettingsSection title={messages.proposalsTitle}>
          <SettingSwitch
            label={messages.allowProposals}
            help={messages.allowProposalsHelp}
            checked={settings.allowProposals}
            disabled={disabled}
            onChange={(allowProposals) => update.mutate({ allowProposals })}
          />
        </SettingsSection>
        <SettingsSection title={messages.priorityTitle} description={messages.priorityDescription}>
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
        </SettingsSection>
      </Rows>
    </Box>
  );
}

function SettingsSection({
  title,
  description,
  children,
}: {
  title: MessageDescriptor;
  description?: MessageDescriptor;
  children: ReactNode;
}) {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid gap-4 py-6 first:pt-0">
      <Box display="grid" spacing="0.25u">
        <Title tagName="h2" id={headingId} size="xxsmall">
          <FormattedMessage {...title} />
        </Title>
        {description ? (
          <Text size="small" wrapStyle="pretty" tone="subtle">
            <FormattedMessage {...description} />
          </Text>
        ) : null}
      </Box>
      {children}
    </section>
  );
}

function SettingSwitch({
  label,
  help,
  checked,
  disabled,
  onChange,
}: {
  label: MessageDescriptor;
  help: MessageDescriptor;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
}) {
  const id = useId();
  return (
    <Row spacing="3u" alignX="spaceBetween" alignY="start" width="auto">
      <Box display="grid" spacing="0.25u">
        <label id={`${id}-label`} htmlFor={id} className="text-sm font-medium">
          <FormattedMessage {...label} />
        </label>
        <Text id={`${id}-help`} size="small" wrapStyle="pretty" tone="subtle">
          <FormattedMessage {...help} />
        </Text>
      </Box>
      <Switch
        id={id}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-help`}
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
      />
    </Row>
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
                  const name = formatLocaleDisplayName(intl, locale);
                  return (
                    <CommandItem
                      key={locale}
                      value={locale}
                      onSelect={() => {
                        setOpen(false);
                        onAdd(locale);
                      }}
                    >
                      <Text tagName="span" lineClamp={1} size="inherit">
                        {name}
                      </Text>
                      <Box tagName="span" pushToEnd textSize="xsmall" textTone="subtle">
                        {locale}
                      </Box>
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
