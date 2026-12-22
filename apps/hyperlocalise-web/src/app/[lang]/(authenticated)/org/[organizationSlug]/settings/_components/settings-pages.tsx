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
import { Text, Title } from "@/components/ui/typography";
import { Rows } from "@/components/ui/layout/rows";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { getAppLocale } from "@/lib/app-i18n/server-locale";

import { GeneralSettingsView } from "./general-settings-view";
import { AccountProfileForm } from "./account-profile-form";
import { NotificationPreferencesSection } from "./notification-preferences-section";
import { PreferencesForm } from "./preferences-form";
import { SampleWorkspaceSection } from "./sample-workspace-section";
import { SettingsPageBody, SettingsPageHeader } from "./settings-page-chrome";
import { WorkspaceSettingsForm } from "./workspace-settings-form";

type GeneralSettingsPageProps = {
  canManageSampleData: boolean;
  canUpdateWorkspace: boolean;
  organizationName: string;
  organizationSlug: string;
};

type AccountPageProps = {
  organizationSlug: string;
  userEmail: string;
  firstName: string;
  lastName: string;
};

export async function GeneralSettingsPageContent({
  canManageSampleData,
  canUpdateWorkspace,
  organizationName,
  organizationSlug,
}: GeneralSettingsPageProps) {
  return (
    <SettingsPageBody width="form" data-testid="page-settings-general">
      <GeneralSettingsView
        workspace={
          <WorkspaceSettingsForm
            canUpdateWorkspace={canUpdateWorkspace}
            organizationName={organizationName}
            organizationSlug={organizationSlug}
          />
        }
        sampleData={
          canManageSampleData ? (
            <SampleWorkspaceSection organizationSlug={organizationSlug} />
          ) : null
        }
      />
    </SettingsPageBody>
  );
}

export async function AccountSettingsPageContent({
  organizationSlug,
  userEmail,
  firstName,
  lastName,
}: AccountPageProps) {
  const intl = getIntlShape(await getAppLocale());

  return (
    <SettingsPageBody width="form" data-testid="page-settings-account">
      <Rows spacing="4u">
        <Rows tagName="header" spacing="1u">
          <Title tagName="h1" typographyRole="page-title" tone="content">
            {intl.formatMessage({
              defaultMessage: "Account",
              id: "LRlVY40lAz",
              description: "Account settings page heading",
            })}
          </Title>
          <Text size="small" tone="subtle">
            {intl.formatMessage({
              defaultMessage: "Manage your profile and account notifications.",
              id: "j71kJkkovr",
              description: "Account settings page description",
            })}
          </Text>
        </Rows>
        <AccountProfileForm email={userEmail} firstName={firstName} lastName={lastName} />
        <NotificationPreferencesSection organizationSlug={organizationSlug} />
      </Rows>
    </SettingsPageBody>
  );
}

export async function PreferencesSettingsPageContent() {
  const intl = getIntlShape(await getAppLocale());

  return (
    <SettingsPageBody width="settings" data-testid="page-settings-preferences">
      <Rows spacing="3u">
        <SettingsPageHeader
          title={intl.formatMessage({
            defaultMessage: "Preferences",
            id: "7Mts/cDWel",
            description: "Preferences settings page heading",
          })}
          description={intl.formatMessage({
            defaultMessage: "Choose how the app looks and behaves for you.",
            id: "hg4fwzhDy5",
            description: "Short introduction on the preferences settings page",
          })}
          visible
        />
        <PreferencesForm />
      </Rows>
    </SettingsPageBody>
  );
}
