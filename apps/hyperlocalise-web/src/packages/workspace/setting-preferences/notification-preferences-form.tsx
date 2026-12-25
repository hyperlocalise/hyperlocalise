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

import { Box } from "@/components/ui/layout/box";
import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/typography";

import { notificationPreferencesFormMessages as messages } from "./notification-preferences-form.messages";

/** Every update at once, or one email for several. */
export type NotificationEmailFormat = "digest" | "immediate";

export type NotificationPreferencesFormValues = {
  emailEnabled: boolean;
  emailFormat: NotificationEmailFormat;
  /** Whether to hear about tasks the person can claim. */
  availableTasks?: boolean;
};

export type NotificationPreferencesFormProps = {
  values: NotificationPreferencesFormValues;
  isSaving?: boolean;
  disabled?: boolean;
  onEmailEnabledChange: (emailEnabled: boolean) => void;
  onEmailFormatChange: (emailFormat: NotificationEmailFormat) => void;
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
    <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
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
          disabled={controlsDisabled || !values.emailEnabled}
          onValueChange={(value) => {
            if (value != null) {
              onEmailFormatChange(value === "immediate" ? "immediate" : "digest");
            }
          }}
        >
          <SelectTrigger variant="ghost" tone="subtle" id="notification-email-format">
            <SelectValue />
          </SelectTrigger>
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
        <Box paddingY="1u">
          <Text size="small" tone="subtle">
            <FormattedMessage {...messages.saving} />
          </Text>
        </Box>
      ) : null}
    </SettingsSection>
  );
}
