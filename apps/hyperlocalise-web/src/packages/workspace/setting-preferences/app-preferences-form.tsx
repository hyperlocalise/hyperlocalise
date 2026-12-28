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
import { useMemo, useState, type ReactNode } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { themeToggleMessages } from "@/components/theme-toggle/theme-toggle.messages";
import { Button } from "@/components/ui/button";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";
import { Rows } from "@/components/ui/layout/rows";
import { LoadError } from "@/components/ui/load-error";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import {
  formatAutomationTimeZoneLabel,
  listAutomationTimeZones,
} from "@/lib/agents/automation-time-zones";

import {
  languageWeekStart,
  WEEK_DAYS,
  weekDayName,
  type WeekDay,
} from "@/lib/primitives/week-start/week-start";
import {
  CONTENT_EDITOR_TEXT_SIZES,
  isContentEditorTextSize,
  type ContentEditorTextSize,
} from "@/packages/content-editor/choosing-row-size/text-size";

import { preferencesFormMessages as messages } from "./app-preferences-form.messages";
import { formatTimestamp } from "@/lib/time-zone/format-timestamp";

type TimezoneOption = {
  id: string;
  label: string;
  searchValue: string;
};

function timezoneOffsetLabel(timezone: string, locale: string) {
  try {
    const part = new Intl.DateTimeFormat(locale, {
      timeZone: timezone,
      timeZoneName: "shortOffset",
    })
      .formatToParts(new Date())
      .find((entry) => entry.type === "timeZoneName")?.value;
    return part ?? timezone;
  } catch {
    return timezone;
  }
}

export type AppPreferences = {
  theme: "system" | "light" | "dark";
  timezone: string;
  hourCycle: "h12" | "h23";
  /** The first day of the week in calendars and Reports; "auto" is the language's own. */
  weekStart: "auto" | WeekDay;
  /** Row size of the content editor grid and tool lists. */
  editorDensity: "comfortable" | "compact";
  /** Clip editor rows to one line, except the active row. */
  editorOneLine: boolean;
  /** Size of sources and translations in the content editor, in percent. */
  editorTextSize: ContentEditorTextSize;
};

/** How the app looks and behaves for one person. Each change saves at once. */
export function AppPreferencesForm({
  preferences,
  languageName,
  isLoading,
  isError,
  isRetrying,
  isSaving,
  renderLanguageDialog,
  onRetry,
  onChange: update,
}: {
  preferences: AppPreferences;
  /** The language of the app, in that language. */
  languageName: string;
  isLoading: boolean;
  isError?: boolean;
  isRetrying?: boolean;
  isSaving: boolean;
  renderLanguageDialog: (props: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
  }) => ReactNode;
  onRetry?: () => void;
  onChange: (change: Partial<AppPreferences>) => void;
}) {
  const intl = useIntl();
  const [languageOpen, setLanguageOpen] = useState(false);
  const timezoneItems = useMemo<TimezoneOption[]>(() => {
    return listAutomationTimeZones(preferences.timezone).map((timezone) => {
      const name = formatAutomationTimeZoneLabel(timezone);
      const offset = timezoneOffsetLabel(timezone, intl.locale);
      return {
        id: timezone,
        label: `${name} (${offset})`,
        searchValue: `${timezone} ${name} ${offset}`,
      };
    });
  }, [intl.locale, preferences.timezone]);
  const selectedTimezone =
    timezoneItems.find((item) => item.id === preferences.timezone) ?? timezoneItems[0];
  const preview = formatTimestamp(new Date(), {
    formatDate: (at, options) =>
      // oxlint-disable-next-line hyperlocalise/one-date-look -- The shared function gives the options.
      intl.formatDate(at, {
        ...options,
        timeZone: preferences.timezone,
        hourCycle: preferences.hourCycle,
      }),
  });

  if (isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.saving} />
      </Text>
    );
  }

  if (isError) {
    return (
      <LoadError
        size="compact"
        title={<FormattedMessage {...messages.loadError} />}
        onRetry={onRetry}
        retrying={isRetrying}
      />
    );
  }

  const themes = [
    { value: "system", label: intl.formatMessage(themeToggleMessages.system) },
    { value: "light", label: intl.formatMessage(themeToggleMessages.light) },
    { value: "dark", label: intl.formatMessage(themeToggleMessages.dark) },
  ];

  const weekStarts: { value: AppPreferences["weekStart"]; label: string }[] = [
    {
      value: "auto",
      label: intl.formatMessage(messages.weekStartAuto, {
        weekday: weekDayName(intl, languageWeekStart(intl.locale)),
      }),
    },
    ...WEEK_DAYS.map((day) => ({ value: day, label: weekDayName(intl, day) })),
  ];

  const textSizes = CONTENT_EDITOR_TEXT_SIZES.map((size) => ({
    value: String(size),
    label: intl.formatNumber(size / 100, { style: "percent" }),
  }));

  return (
    <Rows spacing="4u">
      <SettingsSection title={intl.formatMessage(messages.appearanceTitle)}>
        <SettingsItem
          label={intl.formatMessage(messages.themeLabel)}
          description={intl.formatMessage(messages.themeHelp)}
        >
          <Select
            value={preferences.theme}
            items={themes}
            disabled={isSaving}
            onValueChange={(value) => {
              if (value === "system" || value === "light" || value === "dark") {
                update({ theme: value });
              }
            }}
          >
            <SelectTrigger
              variant="ghost"
              tone="subtle"
              aria-label={intl.formatMessage(messages.themeLabel)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {themes.map(({ value, label }) => (
                <SelectItem key={value} value={value} label={label}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.densityLabel)}
          description={intl.formatMessage(messages.densityHelp)}
        >
          <Select
            value={preferences.editorDensity}
            items={[
              { value: "comfortable", label: intl.formatMessage(messages.rowSizeComfortable) },
              { value: "compact", label: intl.formatMessage(messages.rowSizeCompact) },
            ]}
            disabled={isSaving}
            onValueChange={(value) => {
              if (value === "comfortable" || value === "compact") {
                update({ editorDensity: value });
              }
            }}
          >
            <SelectTrigger
              variant="ghost"
              tone="subtle"
              aria-label={intl.formatMessage(messages.densityLabel)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem
                value="comfortable"
                label={intl.formatMessage(messages.rowSizeComfortable)}
              >
                <FormattedMessage {...messages.rowSizeComfortable} />
              </SelectItem>
              <SelectItem value="compact" label={intl.formatMessage(messages.rowSizeCompact)}>
                <FormattedMessage {...messages.rowSizeCompact} />
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.textSizeLabel)}
          description={intl.formatMessage(messages.textSizeHelp)}
        >
          <Select
            value={String(preferences.editorTextSize)}
            items={textSizes}
            disabled={isSaving}
            onValueChange={(value) => {
              const size = Number(value);
              if (isContentEditorTextSize(size)) {
                update({ editorTextSize: size });
              }
            }}
          >
            <SelectTrigger
              variant="ghost"
              tone="subtle"
              aria-label={intl.formatMessage(messages.textSizeLabel)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {textSizes.map(({ value, label }) => (
                <SelectItem key={value} value={value} label={label}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.oneLineLabel)}
          description={intl.formatMessage(messages.oneLineDescription)}
          htmlFor="preferences-editor-one-line"
        >
          <Switch
            id="preferences-editor-one-line"
            checked={preferences.editorOneLine}
            disabled={isSaving}
            onCheckedChange={(checked) => {
              update({ editorOneLine: checked });
            }}
          />
        </SettingsItem>
      </SettingsSection>

      <SettingsSection title={intl.formatMessage(messages.languageAndTime)}>
        <SettingsItem
          label={intl.formatMessage(messages.languageTitle)}
          description={intl.formatMessage(messages.languageHelp)}
        >
          <Button
            type="button"
            variant="quiet"

            disabled={isSaving}
            aria-haspopup="dialog"
            onClick={() => setLanguageOpen(true)}
          >
            <VisuallyHidden>{intl.formatMessage(messages.languageTitle)} </VisuallyHidden>
            {languageName}
            <CaretDownIcon className="size-4" aria-hidden="true" />
          </Button>
          {renderLanguageDialog({ open: languageOpen, onOpenChange: setLanguageOpen })}
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.timezoneTitle)}
          description={intl.formatMessage(messages.timezoneHelp)}
        >
          <Combobox
            items={timezoneItems}
            value={selectedTimezone}
            onValueChange={(next) => {
              if (next) {
                update({ timezone: next.id });
              }
            }}
            itemToValue={(item) => item.id}
            itemToLabel={(item) => item.label}
            itemToKeywords={(item) => [item.searchValue]}
            disabled={isSaving}
          >
            <ComboboxInput
              variant="ghost"
              width="small"
              placeholder={intl.formatMessage(messages.timezoneSearch)}
              aria-label={intl.formatMessage(messages.timezoneLabel)}
              disabled={isSaving}
            />
            <ComboboxContent>
              <ComboboxEmpty>
                <FormattedMessage {...messages.timezoneEmpty} />
              </ComboboxEmpty>
              <ComboboxList>
                {(item: TimezoneOption) => (
                  <ComboboxItem key={item.id} value={item}>
                    {item.label}
                  </ComboboxItem>
                )}
              </ComboboxList>
            </ComboboxContent>
          </Combobox>
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.clockLabel)}
          description={`${intl.formatMessage(messages.clockDescription)} ${intl.formatMessage(messages.preview, { sample: preview })}`}
        >
          <Select
            value={preferences.hourCycle}
            items={[
              { value: "h12", label: intl.formatMessage(messages.clock12) },
              { value: "h23", label: intl.formatMessage(messages.clock24) },
            ]}
            disabled={isSaving}
            onValueChange={(value) => {
              if (value === "h12" || value === "h23") {
                update({ hourCycle: value });
              }
            }}
          >
            <SelectTrigger
              variant="ghost"
              tone="subtle"
              aria-label={intl.formatMessage(messages.clockLabel)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="h12" label={intl.formatMessage(messages.clock12)}>
                <FormattedMessage {...messages.clock12} />
              </SelectItem>
              <SelectItem value="h23" label={intl.formatMessage(messages.clock24)}>
                <FormattedMessage {...messages.clock24} />
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.weekStartLabel)}
          description={intl.formatMessage(messages.weekStartHelp)}
        >
          <Select
            value={preferences.weekStart}
            items={weekStarts}
            disabled={isSaving}
            onValueChange={(value) => {
              if (value) update({ weekStart: value });
            }}
          >
            <SelectTrigger
              variant="ghost"
              tone="subtle"
              aria-label={intl.formatMessage(messages.weekStartLabel)}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {weekStarts.map(({ value, label }) => (
                <SelectItem key={value} value={value} label={label}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </SettingsItem>
      </SettingsSection>

      {isSaving ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.saving} />
        </Text>
      ) : null}
    </Rows>
  );
}
