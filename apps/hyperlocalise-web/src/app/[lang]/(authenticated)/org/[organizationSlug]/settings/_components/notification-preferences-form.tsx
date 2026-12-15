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
import { FormattedMessage, useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { SettingsSelectTrigger } from "@/components/settings/settings-select-trigger";
import { Select, SelectContent, SelectItem, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { TypographyP } from "@/components/ui/typography";
import type { UserNotificationEmailFormat } from "@/lib/database/schema/issue-sheet";

import { notificationPreferencesFormMessages as messages } from "./notification-preferences-form.messages";

export type NotificationPreferencesFormValues = {
  emailEnabled: boolean;
  emailFormat: UserNotificationEmailFormat;
  /** Whether to hear about tasks the person can claim. */
  availableTasks?: boolean;
};

export type NotificationPreferencesFormProps = {
  values: NotificationPreferencesFormValues;
  isSaving?: boolean;
  disabled?: boolean;
  onEmailEnabledChange: (emailEnabled: boolean) => void;
  onEmailFormatChange: (emailFormat: UserNotificationEmailFormat) => void;
  onAvailableTasksChange?: (availableTasks: boolean) => void;
};

export function NotificationPreferencesForm({
  values,
  isSaving = false,
  disabled = false,
  onEmailEnabledChange,
  onEmailFormatChange,
  onAvailableTasksChange,
}: NotificationPreferencesFormProps) {
  const intl = useIntl();
  const controlsDisabled = disabled || isSaving;

  return (
    <SettingsSection
      title={intl.formatMessage(messages.sectionTitle)}
      description={intl.formatMessage(messages.sectionDescription)}
    >
      <SettingsItem
        label={intl.formatMessage(messages.emailEnabledLabel)}
        description={intl.formatMessage(messages.emailEnabledDescription)}
        htmlFor="notification-email-enabled"
      >
        <Switch
          id="notification-email-enabled"
          checked={values.emailEnabled}
          disabled={controlsDisabled}
          onCheckedChange={onEmailEnabledChange}
        />
      </SettingsItem>

      {values.emailEnabled ? (
        <SettingsItem
          label={intl.formatMessage(messages.emailFormatLabel)}
          description={intl.formatMessage(messages.emailFormatDescription)}
          htmlFor="notification-email-format"
        >
          <Select
            value={values.emailFormat}
            items={[
              { value: "digest", label: intl.formatMessage(messages.formatDigest) },
              { value: "immediate", label: intl.formatMessage(messages.formatImmediate) },
            ]}
            disabled={controlsDisabled}
            onValueChange={(value) => {
              if (value != null) {
                onEmailFormatChange(value === "immediate" ? "immediate" : "digest");
              }
            }}
          >
            <SettingsSelectTrigger id="notification-email-format">
              <SelectValue />
            </SettingsSelectTrigger>
            <SelectContent>
              <SelectItem value="digest" label={intl.formatMessage(messages.formatDigest)}>
                <FormattedMessage {...messages.formatDigest} />
              </SelectItem>
              <SelectItem value="immediate" label={intl.formatMessage(messages.formatImmediate)}>
                <FormattedMessage {...messages.formatImmediate} />
              </SelectItem>
            </SelectContent>
          </Select>
        </SettingsItem>
      ) : null}

      {onAvailableTasksChange ? (
        <SettingsItem
          label={intl.formatMessage(messages.availableTasksLabel)}
          description={intl.formatMessage(messages.availableTasksDescription)}
          htmlFor="notification-available-tasks"
        >
          <Switch
            id="notification-available-tasks"
            checked={values.availableTasks !== false}
            disabled={controlsDisabled}
            onCheckedChange={onAvailableTasksChange}
          />
        </SettingsItem>
      ) : null}

      {isSaving ? (
        <TypographyP size="small" tone="subtle" className="py-2">
          <FormattedMessage {...messages.saving} />
        </TypographyP>
      ) : null}
    </SettingsSection>
  );
}
