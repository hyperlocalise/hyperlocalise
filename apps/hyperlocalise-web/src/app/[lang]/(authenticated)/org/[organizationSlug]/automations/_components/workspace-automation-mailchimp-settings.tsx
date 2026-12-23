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

import {
  MailchimpResourceTree,
  pruneMailchimpTreeSelection,
  toggleMailchimpTreeSelection,
} from "./mailchimp-resource-tree";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

type MailchimpExistingTranslationPolicy = "seed_empty" | "refresh_imported" | "overwrite_all";

const MAILCHIMP_EXISTING_TRANSLATION_POLICY_LABELS: Record<
  MailchimpExistingTranslationPolicy,
  MessageDescriptor
> = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
};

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
  const intl = useIntl();
  return (
    <Rows spacing="2u">
      <div className="space-y-2">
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
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.mailchimpContentHint} />
        </Text>
      </div>

      <Rows spacing="1u">
        <Label htmlFor="mailchimp-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingMailchimpTranslations} />
        </Label>
        <Select
          value={form.mailchimpExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (
              policy !== "seed_empty" &&
              policy !== "refresh_imported" &&
              policy !== "overwrite_all"
            ) {
              return;
            }
            onChange({ ...form, mailchimpExistingTranslationPolicy: policy });
          }}
        >
          <SelectTrigger id="mailchimp-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(
                MAILCHIMP_EXISTING_TRANSLATION_POLICY_LABELS[
                  form.mailchimpExistingTranslationPolicy
                ],
              )}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(MAILCHIMP_EXISTING_TRANSLATION_POLICY_LABELS) as Array<
                [MailchimpExistingTranslationPolicy, MessageDescriptor]
              >
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage
            {...connectorSettingsMessages.mailchimpExistingHint}
            values={{
              pattern: "{source} [locale]",
              code: (chunks) => <code className="text-xs">{chunks}</code>,
            }}
          />
        </Text>
      </Rows>
    </Rows>
  );
}
