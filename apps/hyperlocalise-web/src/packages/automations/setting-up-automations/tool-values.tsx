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
import { PlugIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LanguageFlag, LanguageList } from "@/components/ui/language";
import { Box } from "@/components/ui/layout/box";
import { PropertyMenu, PropertyPill, type PropertyMenuOption } from "@/components/ui/property-menu";
import type { PopoverWidth } from "@/components/ui/popover";
import { Text } from "@/components/ui/typography";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { formatLocaleOptionLabel } from "@/lib/i18n/locale-display-names.messages";
import {
  EXISTING_TRANSLATION_POLICIES,
  type ExistingTranslationPolicy,
} from "@/packages/automations/choosing-content/existing-translations-field";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { automationToolsMessages as messages } from "./automation-tools.messages";
import { MissingIcon, useToolRow } from "./tool-row";

export type ToolValueOption<T extends string = string> = {
  value: T;
  label: string;
  icon?: ReactNode;
  description?: string;
  keywords?: readonly string[];
};

type ToolMenuProps<T extends string> = {
  /** What the value is, for screen readers and the search field: "Help Center". */
  name: string;
  icon?: ReactNode;
  options: readonly ToolValueOption<T>[];
  /** What to do while nothing is chosen: "Choose a repository". */
  placeholder: string;
  /** The tool can't run without it. */
  required?: boolean;
  loading?: boolean;
  /** Why the list has no options. */
  emptyMessage?: string;
  width?: PopoverWidth;
};

/** One value of a tool, chosen from a list where it stands. */
export function ToolMenu<T extends string>({
  name,
  icon,
  value,
  label,
  options,
  placeholder,
  required = false,
  loading,
  emptyMessage,
  width = "md",
  optionFromSearch,
  onChange,
}: ToolMenuProps<T> & {
  value: T | "";
  /** What the pill says when it isn't the option's own label, or the option hasn't loaded. */
  label?: ReactNode;
  optionFromSearch?: (query: string) => PropertyMenuOption | null;
  onChange: (value: T) => void;
}) {
  const intl = useIntl();
  const { disabled } = useToolRow();
  const chosen = options.find((option) => option.value === value);
  return (
    <PropertyMenu
      name={name}
      value={value ? (label ?? chosen?.label ?? value) : placeholder}
      icon={!value && required ? <MissingIcon /> : (chosen?.icon ?? icon)}
      empty={!value && !required}
      searchPlaceholder={intl.formatMessage(messages.search, { name })}
      groups={[
        {
          id: "options",
          options: options.map((option) => ({
            ...option,
            icon: option.icon ?? icon,
            checked: option.value === value,
            onSelect: () => onChange(option.value),
          })),
        },
      ]}
      loading={loading}
      emptyMessage={emptyMessage}
      disabled={disabled}
      width={width}
      optionFromSearch={optionFromSearch}
    />
  );
}

/** Several values of a tool, ticked in a list where they stand. */
export function ToolMultiMenu<T extends string>({
  name,
  icon,
  values,
  summary,
  options,
  placeholder,
  required = false,
  loading,
  emptyMessage,
  width = "md",
  everything,
  onChange,
}: ToolMenuProps<T> & {
  values: readonly T[];
  /** What the pill says. Left out, it names the first one and counts the rest. */
  summary?: ReactNode;
  /** A first row that stands for all of them, now and later. */
  everything?: { label: string; checked: boolean; onSelect: () => void };
  onChange: (values: T[]) => void;
}) {
  const intl = useIntl();
  const { disabled } = useToolRow();
  const chosen = new Set<string>(values);
  const isEmpty = values.length === 0 && !everything?.checked;
  const first = options.find((option) => chosen.has(option.value));
  const shown = everything?.checked
    ? everything.label
    : isEmpty
      ? placeholder
      : (summary ?? (
          <>
            {first?.label ?? values[0]}
            {values.length > 1 ? ` +${intl.formatNumber(values.length - 1)}` : null}
          </>
        ));
  return (
    <PropertyMenu
      multiple
      name={name}
      value={shown}
      icon={isEmpty && required ? <MissingIcon /> : icon}
      empty={isEmpty && !required}
      searchPlaceholder={intl.formatMessage(messages.search, { name })}
      groups={[
        {
          id: "everything",
          options: everything
            ? [
                {
                  value: "everything",
                  label: everything.label,
                  icon,
                  checked: everything.checked,
                  onSelect: everything.onSelect,
                },
              ]
            : [],
        },
        {
          id: "options",
          options: options.map((option) => ({
            ...option,
            icon: option.icon ?? icon,
            checked: chosen.has(option.value),
            onSelect: () =>
              onChange(
                chosen.has(option.value)
                  ? values.filter((value) => value !== option.value)
                  : [...values, option.value],
              ),
          })),
        },
      ]}
      loading={loading}
      emptyMessage={emptyMessage}
      disabled={disabled}
      width={width}
    />
  );
}

/** A value that takes more than a list to change, so it opens the tool's settings. */
export function ToolSettingsValue({
  name,
  icon,
  missing = false,
  children,
}: {
  name: string;
  icon?: ReactNode;
  /** `children` says what to do, because the tool can't run without it. */
  missing?: boolean;
  children: ReactNode;
}) {
  const viewOnly = useViewOnly();
  const { onOpenSettings } = useToolRow();
  if (viewOnly) {
    return (
      <ViewOnlyValue label={`${name}:`} icon={icon}>
        {missing ? null : children}
      </ViewOnlyValue>
    );
  }
  return (
    <PropertyPill icon={missing ? <MissingIcon /> : icon} onClick={onOpenSettings}>
      <VisuallyHidden>{`${name}:`}</VisuallyHidden> {children}
    </PropertyPill>
  );
}

/** Which account or site the tool uses. Nothing works without it, so it warns while there is none. */
export function ConnectionValue({
  value,
  connections,
  onChange,
}: {
  value: string;
  connections: readonly { id: string; label: string }[];
  onChange: (connectionId: string) => void;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  if (viewOnly && !value) return <NoConnection />;
  return (
    <ToolMenu
      required
      name={intl.formatMessage(messages.connection)}
      icon={<PlugIcon />}
      value={value}
      options={connections.map(({ id, label }) => ({ value: id, label }))}
      placeholder={intl.formatMessage(messages.chooseConnection)}
      emptyMessage={intl.formatMessage(messages.noConnections)}
      onChange={onChange}
    />
  );
}

/** For people who can't change the tool. */
export function NoConnection() {
  return (
    <ViewOnlyValue icon={<MissingIcon />}>
      <FormattedMessage {...messages.noConnection} />
    </ViewOnlyValue>
  );
}

/** Names while there are few. More of them get codes, which also fit on a phone. */
function ToolLanguages({ locales }: { locales: readonly string[] }) {
  return <LanguageList locales={locales} limit={3} show={locales.length > 2 ? "code" : "name"} />;
}

/** The languages of the project, which the tool translates into. They open the settings. */
export function LanguagesValue({ locales }: { locales: readonly string[] }) {
  const intl = useIntl();
  if (locales.length === 0) return null;
  return (
    <ToolSettingsValue name={intl.formatMessage(messages.languages)}>
      <ToolLanguages locales={locales} />
    </ToolSettingsValue>
  );
}

/** The languages of the tool itself, ticked in a list. */
export function LanguagesMenu({
  values,
  locales,
  emptyMessage,
  everything,
  onChange,
}: {
  values: readonly string[];
  /** The languages to choose from. */
  locales: readonly string[];
  emptyMessage: string;
  everything?: { label: string; checked: boolean; onSelect: () => void };
  onChange: (locales: string[]) => void;
}) {
  const intl = useIntl();
  // A language that is no longer offered stays in the list, so that it can be turned off.
  const offered = [...new Set([...locales, ...values])];
  const shown = everything?.checked ? locales : values;
  return (
    <ToolMultiMenu
      required
      name={intl.formatMessage(messages.languages)}
      values={values}
      summary={<ToolLanguages locales={shown} />}
      options={offered.map((locale) => ({
        value: locale,
        label: formatLocaleOptionLabel(intl, locale),
        icon: <LanguageFlag locale={locale} />,
      }))}
      placeholder={intl.formatMessage(messages.chooseLanguages)}
      emptyMessage={emptyMessage}
      everything={everything}
      onChange={(next) => onChange(next.toSorted())}
    />
  );
}

/** What happens to translations the service already has. */
export function ExistingTranslationsValue({
  value,
  onChange,
}: {
  value: ExistingTranslationPolicy;
  onChange: (value: ExistingTranslationPolicy) => void;
}) {
  const intl = useIntl();
  const name = intl.formatMessage(choosingContentMessages.existingTranslations);
  return (
    <ToolMenu
      name={name}
      value={value}
      options={EXISTING_TRANSLATION_POLICIES.map((policy) => ({
        value: policy.value,
        label: intl.formatMessage(policy.label),
      }))}
      placeholder={name}
      onChange={onChange}
    />
  );
}

/** What a tool does, in the row of one that has nothing to choose. */
export function ToolNote({ children }: { children: ReactNode }) {
  const viewOnly = useViewOnly();
  return (
    <Box paddingX={viewOnly ? "0" : "1u"} paddingY="0.5u">
      <Text size="small" tone="subtle" wrapStyle="pretty">
        {children}
      </Text>
    </Box>
  );
}
