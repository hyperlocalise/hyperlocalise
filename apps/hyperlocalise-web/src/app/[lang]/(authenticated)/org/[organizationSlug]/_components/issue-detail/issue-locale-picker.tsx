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
import { useMemo } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Box } from "@/components/ui/layout/box";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FilterSelectTrigger } from "@/components/ui/filter-field";
import {
  formatLocaleDisplayName,
  formatLocaleOptionLabel,
} from "@/lib/i18n/locale-display-names.messages";
import { cn } from "@/lib/primitives/cn";

import { issueLocalePickerMessages as messages } from "./issue-locale-picker.messages";

const ANY_LOCALE_VALUE = "__any_locale__";
const CLEAR_LOCALE_VALUE = "__clear_locale__";

export function buildIssueLocaleOptions(locales: string[], currentValue?: string | null) {
  const merged = new Set<string>();
  for (const locale of locales) {
    const trimmed = locale.trim();
    if (trimmed) {
      merged.add(trimmed);
    }
  }
  if (currentValue?.trim()) {
    merged.add(currentValue.trim());
  }
  return [...merged].toSorted((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

export function collectOrganizationIssueLocales(
  projects: Array<{ targetLocales?: string[] | null }>,
) {
  return buildIssueLocaleOptions(projects.flatMap((project) => project.targetLocales ?? []));
}

function normalizeProjectLocaleList(locales?: string[] | null) {
  return (locales ?? []).map((locale) => locale.trim()).filter(Boolean);
}

export function resolveIssueCreateLocaleOptions(input: {
  resolvedProjectId?: string;
  projects?: Array<{ id: string; targetLocales?: string[] | null }>;
  projectTargetLocales?: string[];
  fetchedProjectId?: string;
}) {
  if (input.resolvedProjectId) {
    const listLocales = normalizeProjectLocaleList(
      input.projects?.find((project) => project.id === input.resolvedProjectId)?.targetLocales,
    );
    if (listLocales.length > 0) {
      return listLocales;
    }
    if (
      input.fetchedProjectId === input.resolvedProjectId &&
      input.projectTargetLocales !== undefined
    ) {
      return normalizeProjectLocaleList(input.projectTargetLocales);
    }
    return [];
  }
  return collectOrganizationIssueLocales(input.projects ?? []);
}

export function shouldSanitizeIssueCreateTargetLocale(input: {
  resolvedProjectId?: string;
  projects?: Array<{ id: string; targetLocales?: string[] | null }>;
  fetchedProjectId?: string;
  isProjectLocalesFetching?: boolean;
}) {
  if (!input.resolvedProjectId) {
    return false;
  }

  const listLocales = normalizeProjectLocaleList(
    input.projects?.find((project) => project.id === input.resolvedProjectId)?.targetLocales,
  );
  if (listLocales.length > 0) {
    return true;
  }
  if (input.isProjectLocalesFetching) {
    return false;
  }

  return input.fetchedProjectId === input.resolvedProjectId;
}

export function sanitizeIssueCreateTargetLocale(input: {
  currentLocale: string;
  resolvedProjectId?: string;
  projects?: Array<{ id: string; targetLocales?: string[] | null }>;
  projectTargetLocales?: string[];
  fetchedProjectId?: string;
}) {
  const trimmedLocale = input.currentLocale.trim();
  if (!input.resolvedProjectId || !trimmedLocale) {
    return input.currentLocale;
  }

  const localeOptions = resolveIssueCreateLocaleOptions({
    resolvedProjectId: input.resolvedProjectId,
    projects: input.projects,
    projectTargetLocales: input.projectTargetLocales,
    fetchedProjectId: input.fetchedProjectId,
  });
  if (!localeOptions.length || !localeOptions.includes(trimmedLocale)) {
    return "";
  }

  return input.currentLocale;
}

export function IssueLocalePicker({
  value,
  onValueChange,
  locales,
  allowClear = false,
  allowAny = false,
  disabled = false,
  className,
  triggerClassName,
  placeholder,
  id,
  size = "default",
  variant = "default",
  showIcon = true,
  "aria-label": ariaLabel,
}: {
  value: string | null | undefined;
  onValueChange: (locale: string | null) => void;
  locales: string[];
  allowClear?: boolean;
  allowAny?: boolean;
  disabled?: boolean;
  className?: string;
  triggerClassName?: string;
  placeholder?: string;
  id?: string;
  size?: "sm" | "default";
  /** `filter` matches the other controls in a `FilterField`. */
  variant?: "default" | "filter";
  showIcon?: boolean;
  "aria-label"?: string;
}) {
  const intl = useIntl();
  const options = useMemo(() => buildIssueLocaleOptions(locales, value), [locales, value]);
  const resolvedPlaceholder = placeholder ?? intl.formatMessage(messages.placeholder);
  const trimmedValue = value?.trim() || null;
  const selectValue = trimmedValue
    ? trimmedValue
    : allowAny
      ? ANY_LOCALE_VALUE
      : allowClear
        ? CLEAR_LOCALE_VALUE
        : null;
  const hasChoices = options.length > 0 || allowAny || allowClear;

  const Trigger = variant === "filter" ? FilterSelectTrigger : SelectTrigger;

  return (
    <Select
      value={selectValue}
      disabled={disabled || !hasChoices}
      onValueChange={(next) => {
        if (!next || next === ANY_LOCALE_VALUE || next === CLEAR_LOCALE_VALUE) {
          onValueChange(null);
          return;
        }
        onValueChange(next);
      }}
    >
      <Trigger
        id={id}
        size={size}
        showIcon={showIcon}
        aria-label={ariaLabel ?? resolvedPlaceholder}
        className={cn("w-full", triggerClassName)}
      >
        <SelectValue placeholder={resolvedPlaceholder}>
          {trimmedValue ? (
            <Text tagName="span" lineClamp={1} size="inherit">
              {formatLocaleDisplayName(intl, trimmedValue)}
            </Text>
          ) : allowAny ? (
            intl.formatMessage(messages.anyLocale)
          ) : allowClear ? (
            intl.formatMessage(messages.clearLocale)
          ) : undefined}
        </SelectValue>
      </Trigger>
      <SelectContent
        align="start"
        alignItemWithTrigger={false}
        width="content"
        className={className}
      >
        {allowAny ? (
          <SelectItem value={ANY_LOCALE_VALUE} label={intl.formatMessage(messages.anyLocale)}>
            <FormattedMessage {...messages.anyLocale} />
          </SelectItem>
        ) : null}
        {allowClear && !allowAny ? (
          <SelectItem value={CLEAR_LOCALE_VALUE} label={intl.formatMessage(messages.clearLocale)}>
            <FormattedMessage {...messages.clearLocale} />
          </SelectItem>
        ) : null}
        {options.length === 0 && !trimmedValue ? (
          <Box paddingX="1.5u" paddingY="1u" textSize="small" textTone="subtle">
            <FormattedMessage {...messages.emptyProjectLocales} />
          </Box>
        ) : null}
        {options.map((locale) => (
          <SelectItem key={locale} value={locale} label={formatLocaleOptionLabel(intl, locale)}>
            <Text tagName="span" lineClamp={1} size="inherit">
              {formatLocaleDisplayName(intl, locale)}
            </Text>
            <Text tagName="span" font="mono" tone="subtle" size="inherit">
              {locale}
            </Text>
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
