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
import { ExistingTranslationsField } from "@/packages/automations/choosing-content/existing-translations-field";

import {
  MailchimpResourceTree,
  pruneMailchimpTreeSelection,
  toggleMailchimpTreeSelection,
} from "./mailchimp-resource-tree";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export function WorkspaceAutomationMailchimpSettings({
  organizationSlug,
  form,
  mailchimpConnected,
  disabled,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  mailchimpConnected: boolean;
  disabled?: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  return (
    <Rows spacing="2u">
      <Rows spacing="1u">
        <Text tagName="span" size="small" weight="medium">
          <FormattedMessage {...connectorSettingsMessages.contentToTranslate} />
        </Text>
        <MailchimpResourceTree
          organizationSlug={organizationSlug}
          enabled={form.mailchimpEnabled && mailchimpConnected}
          connected={mailchimpConnected}
          disabled={disabled}
          selection={{
            campaign: form.mailchimpCampaignIds,
            template: form.mailchimpTemplateIds,
          }}
          onToggle={(kind, id) => onChange(toggleMailchimpTreeSelection(form, kind, id))}
          onPruneSelection={(kind, ids) => onChange(pruneMailchimpTreeSelection(form, kind, ids))}
        />
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.mailchimpContentHint} />
        </Text>
      </Rows>

      <ExistingTranslationsField
        id="mailchimp-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingMailchimpTranslations} />}
        hint={
          <FormattedMessage
            {...connectorSettingsMessages.mailchimpExistingHint}
            values={{
              pattern: "{source} [locale]",
              code: (chunks) => <code className="text-xs">{chunks}</code>,
            }}
          />
        }
        value={form.mailchimpExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, mailchimpExistingTranslationPolicy: policy })}
      />
    </Rows>
  );
}
