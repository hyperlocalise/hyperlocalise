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

import {
  CustomerIoResourceTree,
  toggleCustomerIoTreeActionSelection,
  toggleCustomerIoTreeSelection,
} from "./customer-io-resource-tree";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export function WorkspaceAutomationCustomerIoSettings({
  organizationSlug,
  form,
  customerIoConnected,
  onChange,
}: {
  organizationSlug: string;
  form: WorkspaceAutomationFormState;
  customerIoConnected: boolean;
  onChange: (next: WorkspaceAutomationFormState) => void;
}) {
  const pickersEnabled = form.customerIoEnabled && customerIoConnected;

  return (
    <Rows spacing="2u">
      <Text size="small" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.customerIoScope} />
      </Text>
      <Rows spacing="1u">
        <Text tagName="span" size="small" weight="medium">
          <FormattedMessage {...connectorSettingsMessages.contentToTranslate} />
        </Text>
        <CustomerIoResourceTree
          organizationSlug={organizationSlug}
          enabled={pickersEnabled}
          connected={customerIoConnected}
          selection={{
            broadcast: form.customerIoBroadcastIds,
            campaign: form.customerIoCampaignIds,
            newsletter: form.customerIoNewsletterIds,
            transactional: form.customerIoTransactionalMessageIds,
          }}
          actionSelection={{
            broadcast: form.customerIoBroadcastActions,
            campaign: form.customerIoCampaignActions,
            newsletter: form.customerIoNewsletterActions,
            transactional: form.customerIoTransactionalMessageActions,
          }}
          onToggle={(kind, id) => {
            onChange(toggleCustomerIoTreeSelection(form, kind, id));
          }}
          onToggleAction={(kind, resourceId, actionId, visibleActionIds) => {
            onChange(
              toggleCustomerIoTreeActionSelection(
                form,
                kind,
                resourceId,
                actionId,
                visibleActionIds,
              ),
            );
          }}
        />
        <Text size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.customerIoContentHint} />
        </Text>
      </Rows>

      <ExistingTranslationsField
        id="customer-io-existing-translation-policy"
        label={<FormattedMessage {...connectorSettingsMessages.existingTranslations} />}
        hint={
          <FormattedMessage {...connectorSettingsMessages.existingCustomerIoTranslationsHint} />
        }
        value={form.customerIoExistingTranslationPolicy}
        onChange={(policy) => onChange({ ...form, customerIoExistingTranslationPolicy: policy })}
      />

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.customerIoOverwriteWhenRemoteNewer}
          onCheckedChange={(checked) =>
            onChange({ ...form, customerIoOverwriteWhenRemoteNewer: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.overwriteCustomerIoTranslations} />
      </label>
    </Rows>
  );
}
