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
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Rows } from "@/components/ui/layout/rows";
import { Text } from "@/components/ui/typography";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import type { HubspotExistingTranslationPolicy } from "@/lib/hubspot/existing-translation-policy";

import { HubspotResourceTree, toggleHubspotTreeSelection } from "./hubspot-resource-tree";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

const HUBSPOT_EXISTING_TRANSLATION_POLICY_LABELS: Record<
  HubspotExistingTranslationPolicy,
  MessageDescriptor
> = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
};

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
  const intl = useIntl();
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
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.hubspotContentHint} />
        </Text>
      </Rows>
      <Rows spacing="1u">
        <Label htmlFor="hubspot-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingHubspotTranslations} />
        </Label>
        <Select
          value={form.hubspotExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (
              policy !== "seed_empty" &&
              policy !== "refresh_imported" &&
              policy !== "overwrite_all"
            ) {
              return;
            }
            onChange({ ...form, hubspotExistingTranslationPolicy: policy });
          }}
        >
          <SelectTrigger id="hubspot-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                HUBSPOT_EXISTING_TRANSLATION_POLICY_LABELS[form.hubspotExistingTranslationPolicy],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(HUBSPOT_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [HubspotExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingHubspotTranslationsHint} />
        </Text>
      </Rows>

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
