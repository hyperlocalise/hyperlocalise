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
import { useMemo, useState } from "react";
import { CaretDownIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { LocaleDialog } from "@/components/locale-toggle/locale-dialog";
import { buildLocalePickerEntries } from "@/components/locale-toggle/locale-regions";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { SettingsSelectTrigger } from "@/components/settings/settings-select-trigger";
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
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";
import { useUserPreferences } from "@/components/user-preferences/user-preferences-provider";
import {
  formatAutomationTimeZoneLabel,
  listAutomationTimeZones,
} from "@/lib/agents/automation-time-zones";
import { isUserEditorDensity } from "@/lib/user-preferences/user-preferences";

import { preferencesFormMessages as messages } from "./preferences-form.messages";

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

export function PreferencesForm() {
  const intl = useIntl();
  const { isLoading, isSaving, preferences, update } = useUserPreferences();
  const [languageOpen, setLanguageOpen] = useState(false);
  const language = useMemo(
    () =>
      buildLocalePickerEntries(intl.locale).find((entry) => entry.locale === preferences.locale),
    [intl.locale, preferences.locale],
  );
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
  const preview = intl.formatDate(new Date(), {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: preferences.timezone,
    hourCycle: preferences.hourCycle,
  });

  if (isLoading) {
    return (
      <Text size="small" tone="subtle">
        <FormattedMessage {...messages.saving} />
      </Text>
    );
  }

  const themes = [
    { value: "system", label: intl.formatMessage(themeToggleMessages.system) },
    { value: "light", label: intl.formatMessage(themeToggleMessages.light) },
    { value: "dark", label: intl.formatMessage(themeToggleMessages.dark) },
  ];

  return (
    <Rows spacing="8u">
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
                void update({ theme: value });
              }
            }}
          >
            <SettingsSelectTrigger aria-label={intl.formatMessage(messages.themeLabel)}>
              <SelectValue />
            </SettingsSelectTrigger>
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
              if (isUserEditorDensity(value)) {
                void update({ editorDensity: value });
              }
            }}
          >
            <SettingsSelectTrigger aria-label={intl.formatMessage(messages.densityLabel)}>
              <SelectValue />
            </SettingsSelectTrigger>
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
          label={intl.formatMessage(messages.oneLineLabel)}
          description={intl.formatMessage(messages.oneLineDescription)}
          htmlFor="preferences-editor-one-line"
        >
          <Switch
            id="preferences-editor-one-line"
            checked={preferences.editorOneLine}
            disabled={isSaving}
            onCheckedChange={(checked) => {
              void update({ editorOneLine: checked });
            }}
          />
        </SettingsItem>
        <SettingsItem
          label={intl.formatMessage(messages.unicornLabel)}
          description={intl.formatMessage(messages.unicornDescription)}
          htmlFor="preferences-show-unicorn"
        >
          <Switch
            id="preferences-show-unicorn"
            checked={preferences.showUnicorn}
            disabled={isSaving}
            onCheckedChange={(checked) => {
              void update({ showUnicorn: checked });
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
            className="gap-2 px-1"
            disabled={isSaving}
            aria-label={intl.formatMessage(messages.languageTitle)}
            aria-haspopup="dialog"
            onClick={() => setLanguageOpen(true)}
          >
            {language?.nativeLanguage ?? preferences.locale}
            <CaretDownIcon className="size-4" aria-hidden="true" />
          </Button>
          <LocaleDialog open={languageOpen} onOpenChange={setLanguageOpen} />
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
                void update({ timezone: next.id });
              }
            }}
            itemToValue={(item) => item.id}
            itemToLabel={(item) => item.label}
            itemToKeywords={(item) => [item.searchValue]}
            disabled={isSaving}
          >
            <ComboboxInput
              className="w-48 border-transparent bg-transparent shadow-none"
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
                void update({ hourCycle: value });
              }
            }}
          >
            <SettingsSelectTrigger aria-label={intl.formatMessage(messages.clockLabel)}>
              <SelectValue />
            </SettingsSelectTrigger>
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
      </SettingsSection>

      {isSaving ? (
        <Text size="small" tone="subtle">
          <FormattedMessage {...messages.saving} />
        </Text>
      ) : null}
    </Rows>
  );
}
