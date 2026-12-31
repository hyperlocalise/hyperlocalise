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
import { PageHeader } from "@/components/ui/page-header";
import { Box } from "@/components/ui/layout/box";
import { Rows } from "@/components/ui/layout/rows";
import { getIntlShape } from "@/lib/app-i18n/intl";
import { getAppLocale } from "@/lib/app-i18n/server-locale";

import { GeneralSettingsView } from "@/packages/workspace/editing-workspace/general-settings-view";
import { AccountProfileForm } from "./account-profile-form";
import { ConnectedAgentsSection } from "./connected-agents-section";
import { NotificationPreferencesSection } from "./notification-preferences-section";
import { PreferencesForm } from "./preferences-form";
import { SampleWorkspaceSection } from "./sample-workspace-section";
import { SettingsPageBody } from "@/packages/workspace/browsing-settings/settings-layout";
import { SignInsSection } from "./sign-ins-section";
import { WorkspaceAiSwitch } from "./workspace-ai-switch";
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
        ai={
          <WorkspaceAiSwitch
            organizationSlug={organizationSlug}
            canUpdateWorkspace={canUpdateWorkspace}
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
        <PageHeader
          titleVisibility="visible"
          title={intl.formatMessage({
            defaultMessage: "Account",
            id: "LRlVY40lAz",
            description: "Account settings page heading",
          })}
          description={intl.formatMessage({
            defaultMessage: "Manage your profile and account notifications.",
            id: "j71kJkkovr",
            description: "Account settings page description",
          })}
        />
        <AccountProfileForm email={userEmail} firstName={firstName} lastName={lastName} />
        <SignInsSection />
        <ConnectedAgentsSection organizationSlug={organizationSlug} />
        {/* Notification emails link here to change or stop them. */}
        <Box id="notifications">
          <NotificationPreferencesSection
            organizationSlug={organizationSlug}
            userEmail={userEmail}
          />
        </Box>
      </Rows>
    </SettingsPageBody>
  );
}

export async function PreferencesSettingsPageContent() {
  const intl = getIntlShape(await getAppLocale());

  return (
    <SettingsPageBody width="settings" data-testid="page-settings-preferences">
      <Rows spacing="4u">
        <PageHeader
          titleVisibility="visible"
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
        />
        <PreferencesForm />
      </Rows>
    </SettingsPageBody>
  );
}
