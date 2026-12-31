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
import { FormattedMessage } from "react-intl";

import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { OptionCheckbox, OptionRow, OptionSection } from "@/components/ui/option-row";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";
import { choosingContentMessages } from "@/packages/automations/choosing-content/choosing-content.messages";

import { HubspotResourceTree, toggleHubspotTreeSelection } from "./hubspot-resource-tree";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export function WorkspaceAutomationHubspotSettings({
  organizationSlug,
  form,
  hubspotConnected,
  disabled,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  hubspotConnected: boolean;
  disabled?: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  return (
    <Rows spacing="2u">
      <OptionSection title={<FormattedMessage {...choosingContentMessages.whatComesIn} />}>
        <HubspotResourceTree
          organizationSlug={organizationSlug}
          enabled={form.hubspotEnabled && hubspotConnected}
          connected={hubspotConnected}
          disabled={disabled}
          selection={{
            email: form.hubspotEmailIds,
            form: form.hubspotFormIds,
            blog: form.hubspotBlogPostIds,
            "landing-page": form.hubspotLandingPageIds,
            "website-page": form.hubspotWebsitePageIds,
            "message-template": form.hubspotMessageTemplateIds,
          }}
          onToggle={(kind, id) => onChange(toggleHubspotTreeSelection(form, kind, id))}
        />
        <Text size="small" tone="subtle" wrapStyle="pretty">
          <FormattedMessage {...connectorSettingsMessages.hubspotContentHint} />
        </Text>
      </OptionSection>
      <OptionSection
        title={<FormattedMessage {...choosingContentMessages.whenTranslationExists} />}
      >
        <ExistingTranslationsField
          hint={<FormattedMessage {...connectorSettingsMessages.existingHubspotTranslationsHint} />}
          value={form.hubspotExistingTranslationPolicy}
          onChange={(policy) => onChange({ ...form, hubspotExistingTranslationPolicy: policy })}
        />
        <OptionRow label={<FormattedMessage {...choosingContentMessages.sendingBack} />}>
          <OptionCheckbox
            checked={form.hubspotOverwriteWhenRemoteNewer}
            onCheckedChange={(hubspotOverwriteWhenRemoteNewer) =>
              onChange({ ...form, hubspotOverwriteWhenRemoteNewer })
            }
          >
            <FormattedMessage {...connectorSettingsMessages.overwriteHubspotCopies} />
          </OptionCheckbox>
        </OptionRow>
      </OptionSection>
    </Rows>
  );
}
