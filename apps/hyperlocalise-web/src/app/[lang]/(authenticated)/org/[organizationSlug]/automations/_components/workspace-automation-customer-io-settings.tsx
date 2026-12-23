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

import {
  CustomerIoResourceTree,
  toggleCustomerIoTreeActionSelection,
  toggleCustomerIoTreeSelection,
} from "./customer-io-resource-tree";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

type ExistingTranslationPolicy = "seed_empty" | "refresh_imported" | "overwrite_all";

const POLICY_LABELS: Record<ExistingTranslationPolicy, MessageDescriptor> = {
  seed_empty: connectorSettingsMessages.policySeedEmpty,
  refresh_imported: connectorSettingsMessages.policyRefreshImported,
  overwrite_all: connectorSettingsMessages.policyOverwriteAll,
};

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
  const intl = useIntl();
  const pickersEnabled = form.customerIoEnabled && customerIoConnected;

  return (
    <div className="space-y-4">
      <Text size="xsmall" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.customerIoScope} />
      </Text>
      <div className="space-y-2">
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
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.customerIoContentHint} />
        </Text>
      </div>

      <Rows spacing="1u">
        <Label htmlFor="customer-io-existing-translation-policy">
          <FormattedMessage {...connectorSettingsMessages.existingTranslations} />
        </Label>
        <Select
          value={form.customerIoExistingTranslationPolicy}
          onValueChange={(policy) => {
            if (
              policy !== "seed_empty" &&
              policy !== "refresh_imported" &&
              policy !== "overwrite_all"
            ) {
              return;
            }
            onChange({ ...form, customerIoExistingTranslationPolicy: policy });
          }}
        >
          <SelectTrigger id="customer-io-existing-translation-policy" width="full">
            <SelectValue>
              {intl.formatMessage(POLICY_LABELS[form.customerIoExistingTranslationPolicy])}
            </SelectValue>
          </SelectTrigger>
          <SelectContent>
            {(
              Object.entries(POLICY_LABELS) as Array<[ExistingTranslationPolicy, MessageDescriptor]>
            ).map(([policy, label]) => (
              <SelectItem key={policy} value={policy} label={intl.formatMessage(label)}>
                {intl.formatMessage(label)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Text size="xsmall" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.existingCustomerIoTranslationsHint} />
        </Text>
      </Rows>

      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={form.customerIoOverwriteWhenRemoteNewer}
          onCheckedChange={(checked) =>
            onChange({ ...form, customerIoOverwriteWhenRemoteNewer: checked === true })
          }
        />
        <FormattedMessage {...connectorSettingsMessages.overwriteCustomerIoTranslations} />
      </label>
    </div>
  );
}
