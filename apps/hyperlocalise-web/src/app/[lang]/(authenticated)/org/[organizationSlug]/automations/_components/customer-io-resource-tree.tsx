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
import { useQueries, useQuery } from "@tanstack/react-query";

import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import type {
  CustomerIoResourceList,
  MarketingLibraryItem,
} from "@/lib/go-svc/go-svc-marketing-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import {
  CustomerIoActions,
  CustomerIoContent,
  type CustomerIoActionsRequest,
  type CustomerIoContentKind,
} from "@/packages/automations/choosing-content/customer-io-content";

import { toLoadedContent } from "./to-loaded-content";

export type CustomerIoTreeSelection = Record<CustomerIoContentKind, string[]>;

export type CustomerIoTreeActionSelection = Record<CustomerIoContentKind, Record<string, string[]>>;

const LISTS: Array<{ kind: CustomerIoContentKind; endpoint: CustomerIoResourceList }> = [
  { kind: "broadcast", endpoint: "broadcasts" },
  { kind: "campaign", endpoint: "campaigns" },
  { kind: "newsletter", endpoint: "newsletters" },
  { kind: "transactional", endpoint: "transactional" },
];

export const CUSTOMER_IO_TREE_FIELDS: Record<
  CustomerIoContentKind,
  | "customerIoBroadcastIds"
  | "customerIoCampaignIds"
  | "customerIoNewsletterIds"
  | "customerIoTransactionalMessageIds"
> = {
  broadcast: "customerIoBroadcastIds",
  campaign: "customerIoCampaignIds",
  newsletter: "customerIoNewsletterIds",
  transactional: "customerIoTransactionalMessageIds",
};

export const CUSTOMER_IO_TREE_ACTION_FIELDS: Record<
  CustomerIoContentKind,
  | "customerIoBroadcastActions"
  | "customerIoCampaignActions"
  | "customerIoNewsletterActions"
  | "customerIoTransactionalMessageActions"
> = {
  broadcast: "customerIoBroadcastActions",
  campaign: "customerIoCampaignActions",
  newsletter: "customerIoNewsletterActions",
  transactional: "customerIoTransactionalMessageActions",
};
export function toggleCustomerIoTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: CustomerIoContentKind,
  id: string,
): WorkspaceAutomationFormState {
  const field = CUSTOMER_IO_TREE_FIELDS[kind];
  const actionField = CUSTOMER_IO_TREE_ACTION_FIELDS[kind];
  const ids = form[field];
  if (ids.includes(id)) {
    const nextEntries = { ...form[actionField] };
    delete nextEntries[id];
    return {
      ...form,
      [field]: ids.filter((value) => value !== id),
      [actionField]: nextEntries,
    };
  }
  return {
    ...form,
    [field]: [...ids, id],
  };
}

export function isCustomerIoTreeActionSelected(
  form: WorkspaceAutomationFormState,
  kind: CustomerIoContentKind,
  resourceId: string,
  actionId: string,
): boolean {
  if (!form[CUSTOMER_IO_TREE_FIELDS[kind]].includes(resourceId)) {
    return false;
  }
  const entry = form[CUSTOMER_IO_TREE_ACTION_FIELDS[kind]][resourceId];
  return !entry || entry.includes(actionId);
}

export function toggleCustomerIoTreeActionSelection(
  form: WorkspaceAutomationFormState,
  kind: CustomerIoContentKind,
  resourceId: string,
  actionId: string,
  visibleActionIds: string[],
): WorkspaceAutomationFormState {
  const resourceField = CUSTOMER_IO_TREE_FIELDS[kind];
  const actionField = CUSTOMER_IO_TREE_ACTION_FIELDS[kind];
  const resources = form[resourceField];
  const entries = form[actionField];
  const entry = entries[resourceId];
  const selected = resources.includes(resourceId) && (!entry || entry.includes(actionId));
  if (selected) {
    const remaining = (entry ?? visibleActionIds).filter((id) => id !== actionId);
    if (remaining.length === 0) {
      const nextEntries = { ...entries };
      delete nextEntries[resourceId];
      return {
        ...form,
        [resourceField]: resources.filter((id) => id !== resourceId),
        [actionField]: nextEntries,
      };
    }
    return {
      ...form,
      [actionField]: { ...entries, [resourceId]: remaining },
    };
  }
  return {
    ...form,
    [resourceField]: resources.includes(resourceId) ? resources : [...resources, resourceId],
    [actionField]: { ...entries, [resourceId]: entry ? [...entry, actionId] : [actionId] },
  };
}

function WorkspaceCustomerIoActions({
  organizationSlug,
  request: { kind, itemId, ...choice },
}: {
  organizationSlug: string;
  request: CustomerIoActionsRequest;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const actionsQuery = useQuery({
    queryKey: ["customer-io-actions", organizationSlug, kind, itemId],
    enabled: !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { actions } = await goSvcClient.marketing.customerIoActions(
        organizationSlug,
        { kind, id: itemId },
        { signal },
      );
      return actions;
    },
  });

  return <CustomerIoActions actions={toLoadedContent(actionsQuery, goSvcLoading)} {...choice} />;
}

/** Loads what Customer.io has for the package's `CustomerIoContent`. */
export function CustomerIoResourceTree({
  organizationSlug,
  enabled,
  connected,
  ...content
}: {
  organizationSlug: string;
  enabled: boolean;
  connected: boolean;
  selection: CustomerIoTreeSelection;
  actionSelection: CustomerIoTreeActionSelection;
  disabled?: boolean;
  onToggle: (kind: CustomerIoContentKind, id: string) => void;
  onToggleAction: (
    kind: CustomerIoContentKind,
    resourceId: string,
    actionId: string,
    visibleActionIds: string[],
  ) => void;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const queries = useQueries({
    queries: LISTS.map(({ endpoint }) => ({
      queryKey: [`customer-io-${endpoint}`, organizationSlug],
      enabled: enabled && !goSvcLoading,
      queryFn: async ({ signal }: { signal: AbortSignal }): Promise<MarketingLibraryItem[]> => {
        const lists = await goSvcClient.marketing.customerIoResources(organizationSlug, endpoint, {
          signal,
        });
        // Each list comes alone, under its own key.
        return Object.values(lists).flat();
      },
    })),
  });

  return (
    <CustomerIoContent
      {...content}
      lists={
        enabled
          ? Object.fromEntries(
              LISTS.map(({ kind }, index) => [kind, toLoadedContent(queries[index], goSvcLoading)]),
            )
          : {}
      }
      connected={connected}
      renderActions={(request) => (
        <WorkspaceCustomerIoActions
          key={request.itemId}
          organizationSlug={organizationSlug}
          request={request}
        />
      )}
    />
  );
}
