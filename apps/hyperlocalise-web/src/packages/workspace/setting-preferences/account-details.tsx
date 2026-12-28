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
import { useIntl } from "react-intl";

import { SettingsItem } from "@/components/settings/settings-item";
import { SettingsSection } from "@/components/settings/settings-section";
import { TextSetting } from "@/components/settings/text-setting";
import type { TextSettingState } from "@/components/settings/use-text-setting";
import { Text } from "@/components/ui/typography";

import { accountProfileFormMessages as messages } from "./account-details.messages";

/** Someone's name and email. Each part of the name is saved by itself. */
export function AccountDetails({
  email,
  firstName,
  lastName,
}: {
  email: string;
  firstName: TextSettingState;
  lastName: TextSettingState;
}) {
  const intl = useIntl();

  return (
    <SettingsSection title={intl.formatMessage(messages.sectionTitle)}>
      <TextSetting
        id="account-first-name"
        label={intl.formatMessage(messages.firstName)}
        setting={firstName}
        autoComplete="given-name"
      />
      <TextSetting
        id="account-last-name"
        label={intl.formatMessage(messages.lastName)}
        setting={lastName}
        autoComplete="family-name"
      />
      <SettingsItem control="field" label={intl.formatMessage(messages.email)}>
        <Text tagName="span" size="small" tone="subtle">
          {email}
        </Text>
      </SettingsItem>
    </SettingsSection>
  );
}
