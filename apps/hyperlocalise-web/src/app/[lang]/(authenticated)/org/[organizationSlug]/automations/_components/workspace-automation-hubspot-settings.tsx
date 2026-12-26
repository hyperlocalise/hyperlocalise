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

import { Checkbox } from "@/components/ui/checkbox";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";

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
      <Rows spacing="1u">
        <Text tagName="span" size="small" weight="medium">
          <FormattedMessage {...connectorSettingsMessages.contentToTranslate} />
        </Text>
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
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.hubspotContentHint} />
        </Text>
      </Rows>
      <ExistingTranslationsField
        id="hubspot-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingHubspotTranslations} />}
        hint={<FormattedMessage {...connectorSettingsMessages.existingHubspotTranslationsHint} />}
        value={form.hubspotExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, hubspotExistingTranslationPolicy: policy })}
      />

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.hubspotOverwriteWhenRemoteNewer}
          onCheckedChange={(checked) =>
            onChange({ ...form, hubspotOverwriteWhenRemoteNewer: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.overwriteHubspotCopies} />
      </label>
    </Rows>
  );
}
