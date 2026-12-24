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
import { useState } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { useQuery } from "@tanstack/react-query";
import {
  BellIcon,
  CaretRightIcon,
  ChatTextIcon,
  EnvelopeIcon,
  FolderIcon,
  MegaphoneIcon,
  NewspaperIcon,
  ReceiptIcon,
  RocketIcon,
} from "@phosphor-icons/react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyP } from "@/components/ui/typography";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import type {
  CustomerIoResourceKind,
  CustomerIoResourceList,
  MarketingLibraryItem,
} from "@/lib/go-svc/go-svc-marketing-api";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import { cn } from "@/lib/primitives/cn";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export type CustomerIoTreeResourceKind = CustomerIoResourceKind;

export type CustomerIoTreeSelection = Record<CustomerIoTreeResourceKind, string[]>;

export type CustomerIoTreeActionSelection = Record<
  CustomerIoTreeResourceKind,
  Record<string, string[]>
>;

const TREE_ICON_CLASS = "size-4 shrink-0";

const GROUPS: Array<{
  kind: CustomerIoTreeResourceKind;
  label: MessageDescriptor;
  loadError: MessageDescriptor;
  endpoint: CustomerIoResourceList;
  icon: typeof FolderIcon;
}> = [
  {
    kind: "broadcast",
    label: connectorSettingsMessages.groupBroadcasts,
    loadError: connectorSettingsMessages.broadcastsLoadError,
    endpoint: "broadcasts",
    icon: MegaphoneIcon,
  },
  {
    kind: "campaign",
    label: connectorSettingsMessages.groupCampaigns,
    loadError: connectorSettingsMessages.campaignsLoadError,
    endpoint: "campaigns",
    icon: RocketIcon,
  },
  {
    kind: "newsletter",
    label: connectorSettingsMessages.groupNewsletters,
    loadError: connectorSettingsMessages.newslettersLoadError,
    endpoint: "newsletters",
    icon: NewspaperIcon,
  },
  {
    kind: "transactional",
    label: connectorSettingsMessages.groupTransactional,
    loadError: connectorSettingsMessages.transactionalLoadError,
    endpoint: "transactional",
    icon: ReceiptIcon,
  },
];

function withExtras(loaded: MarketingLibraryItem[], selectedIds: string[]): MarketingLibraryItem[] {
  const byId = new Set(loaded.map((item) => item.id));
  return [...loaded, ...selectedIds.filter((id) => !byId.has(id)).map((id) => ({ id, name: id }))];
}

export const CUSTOMER_IO_TREE_FIELDS: Record<
  CustomerIoTreeResourceKind,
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
  CustomerIoTreeResourceKind,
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
  kind: CustomerIoTreeResourceKind,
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
  kind: CustomerIoTreeResourceKind,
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
  kind: CustomerIoTreeResourceKind,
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

function ActionTypeIcon({ type }: { type: string }) {
  const normalized = type.trim().toLowerCase();
  if (normalized === "email") {
    return <EnvelopeIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />;
  }
  if (normalized === "push") {
    return <BellIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />;
  }
  return <ChatTextIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />;
}

function CustomerIoTreeActions({
  organizationSlug,
  kind,
  resourceId,
  resourceSelected,
  selectedActionIds,
  disabled,
  onToggle,
}: {
  organizationSlug: string;
  kind: CustomerIoTreeResourceKind;
  resourceId: string;
  resourceSelected: boolean;
  selectedActionIds: string[] | undefined;
  disabled: boolean;
  onToggle: (actionId: string, visibleActionIds: string[]) => void;
}) {
  const intl = useIntl();
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const actionsQuery = useQuery({
    queryKey: ["customer-io-actions", organizationSlug, kind, resourceId],
    enabled: !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { actions } = await goSvcClient.marketing.customerIoActions(
        organizationSlug,
        { kind, id: resourceId },
        { signal },
      );
      return actions;
    },
  });

  if (actionsQuery.isLoading || goSvcLoading) {
    return (
      <Box
        display="flex"
        alignY="center"
        spacing="1u"
        paddingY="0.5u"
        paddingStart="6u"
        textSize="small"
        textTone="subtle"
      >
        <Spinner />
        <FormattedMessage {...connectorSettingsMessages.loadingActions} />
      </Box>
    );
  }

  if (actionsQuery.isError) {
    return (
      <Box paddingY="0.5u" paddingStart="6u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.actionsLoadError} />
        </TypographyP>
      </Box>
    );
  }

  const actions = actionsQuery.data ?? [];
  // Only default-language actions are selectable: import/push skip translated
  // variants, so showing them as tickable rows would be misleading.
  const sourceActions = actions.filter((action) => action.language.trim() === "");
  const hiddenTranslations = actions.length - sourceActions.length;
  if (sourceActions.length === 0) {
    return (
      <Box paddingY="0.5u" paddingStart="6u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...connectorSettingsMessages.noActions} />
        </TypographyP>
      </Box>
    );
  }

  return (
    <>
      {sourceActions.map((action) => (
        <Box
          key={action.id}
          display="flex"
          alignY="center"
          spacing="1u"
          paddingY="0.5u"
          paddingStart="6u"
        >
          <span className="inline-flex size-6 shrink-0" aria-hidden />
          <Checkbox
            checked={
              resourceSelected && (!selectedActionIds || selectedActionIds.includes(action.id))
            }
            disabled={disabled}
            onCheckedChange={() =>
              onToggle(
                action.id,
                sourceActions.map((item) => item.id),
              )
            }
            aria-label={intl.formatMessage(connectorSettingsMessages.selectItem, {
              name: action.name || action.id,
            })}
          />
          <ActionTypeIcon type={action.type} />
          <Text tagName="span" minWidth="0" lineClamp={1} size="small" tone="subtle">
            {action.name || action.id}
          </Text>
          <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
            <FormattedMessage
              {...connectorSettingsMessages.defaultLanguageAction}
              values={{ type: action.type }}
            />
          </Text>
        </Box>
      ))}
      {hiddenTranslations > 0 ? (
        <Box paddingY="0.5u" paddingStart="6u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage
              {...connectorSettingsMessages.hiddenVariants}
              values={{ count: hiddenTranslations }}
            />
          </TypographyP>
        </Box>
      ) : null}
    </>
  );
}

function CustomerIoTreeGroup({
  organizationSlug,
  group,
  enabled,
  connected,
  selectedIds,
  actionSelection,
  disabled,
  onToggle,
  onToggleAction,
}: {
  organizationSlug: string;
  group: (typeof GROUPS)[number];
  enabled: boolean;
  connected: boolean;
  selectedIds: string[];
  actionSelection: Record<string, string[]>;
  disabled?: boolean;
  onToggle: (id: string) => void;
  onToggleAction: (resourceId: string, actionId: string, visibleActionIds: string[]) => void;
}) {
  const intl = useIntl();
  const [expandedGroups, setExpandedGroups] = useState(false);
  const [expandedResources, setExpandedResources] = useState<Set<string>>(new Set());
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryQuery = useQuery({
    queryKey: [`customer-io-${group.endpoint}`, organizationSlug],
    enabled: enabled && !goSvcLoading,
    queryFn: async ({ signal }): Promise<MarketingLibraryItem[]> => {
      const lists = await goSvcClient.marketing.customerIoResources(
        organizationSlug,
        group.endpoint,
        { signal },
      );
      // Each list comes alone, under its own key.
      return Object.values(lists).flat();
    },
  });

  const GroupIcon = group.icon;
  const resources = withExtras(libraryQuery.data ?? [], selectedIds);
  const selectedCount = resources.filter((item) => selectedIds.includes(item.id)).length;

  return (
    <Box>
      <Box display="flex" alignY="center" spacing="1u" paddingY="0.5u">
        <Button
          variant="ghost"
          size="icon-xs"
          onClick={() => setExpandedGroups((open) => !open)}
          aria-expanded={expandedGroups}
          aria-label={intl.formatMessage(
            expandedGroups
              ? connectorSettingsMessages.collapseItem
              : connectorSettingsMessages.expandItem,
            { name: intl.formatMessage(group.label) },
          )}
        >
          <CaretRightIcon
            className={cn("size-4 transition-transform", expandedGroups && "rotate-90")}
          />
        </Button>
        <GroupIcon className={TREE_ICON_CLASS} weight="fill" />
        <Text tagName="span" minWidth="0" lineClamp={1} size="small" weight="medium">
          <FormattedMessage {...group.label} />
        </Text>
        {libraryQuery.data ? (
          <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
            {selectedCount > 0
              ? intl.formatMessage(connectorSettingsMessages.selectedCount, {
                  count: selectedCount,
                })
              : intl.formatNumber(resources.length)}
          </Text>
        ) : null}
      </Box>
      {expandedGroups ? (
        <Box paddingStart="2u">
          {libraryQuery.isLoading || (enabled && goSvcLoading) ? (
            <Box paddingStart="4u">
              <Skeleton shape="tile" height={6} />
            </Box>
          ) : libraryQuery.isError ? (
            <Box paddingY="0.5u" paddingStart="4u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...group.loadError} />
              </TypographyP>
            </Box>
          ) : resources.length === 0 ? (
            <Box paddingY="0.5u" paddingStart="4u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...connectorSettingsMessages.noneYet} />
              </TypographyP>
            </Box>
          ) : (
            resources.map((resource) => {
              const checked = selectedIds.includes(resource.id);
              const expanded = expandedResources.has(resource.id);
              return (
                <Box key={resource.id}>
                  <Box display="flex" alignY="center" spacing="1u" paddingY="0.5u">
                    <Button
                      variant="ghost"
                      size="icon-xs"
                      onClick={() =>
                        setExpandedResources((keys) => {
                          const next = new Set(keys);
                          if (next.has(resource.id)) {
                            next.delete(resource.id);
                          } else {
                            next.add(resource.id);
                          }
                          return next;
                        })
                      }
                      aria-expanded={expanded}
                      aria-label={intl.formatMessage(
                        expanded
                          ? connectorSettingsMessages.collapseItem
                          : connectorSettingsMessages.expandItem,
                        { name: resource.name },
                      )}
                    >
                      <CaretRightIcon
                        className={cn("size-4 transition-transform", expanded && "rotate-90")}
                      />
                    </Button>
                    <Checkbox
                      checked={checked}
                      disabled={disabled || !connected}
                      onCheckedChange={() => onToggle(resource.id)}
                      aria-label={intl.formatMessage(connectorSettingsMessages.selectItem, {
                        name: resource.name,
                      })}
                    />
                    <FolderIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />
                    <Text tagName="span" minWidth="0" lineClamp={1} size="small">
                      {resource.name}
                    </Text>
                  </Box>
                  {expanded ? (
                    <CustomerIoTreeActions
                      organizationSlug={organizationSlug}
                      kind={group.kind}
                      resourceId={resource.id}
                      resourceSelected={checked}
                      selectedActionIds={actionSelection[resource.id]}
                      disabled={disabled || !connected}
                      onToggle={(actionId, visibleActionIds) =>
                        onToggleAction(resource.id, actionId, visibleActionIds)
                      }
                    />
                  ) : null}
                </Box>
              );
            })
          )}
        </Box>
      ) : null}
    </Box>
  );
}

export function CustomerIoResourceTree({
  organizationSlug,
  enabled,
  connected,
  selection,
  actionSelection,
  disabled,
  onToggle,
  onToggleAction,
}: {
  organizationSlug: string;
  enabled: boolean;
  connected: boolean;
  selection: CustomerIoTreeSelection;
  actionSelection: CustomerIoTreeActionSelection;
  disabled?: boolean;
  onToggle: (kind: CustomerIoTreeResourceKind, id: string) => void;
  onToggleAction: (
    kind: CustomerIoTreeResourceKind,
    resourceId: string,
    actionId: string,
    visibleActionIds: string[],
  ) => void;
}) {
  return (
    <ScrollArea maxHeight="medium" frame="outline">
      <Box paddingY="0.5u">
        {GROUPS.map((group) => (
          <Box key={group.kind} paddingStart="2u">
            <CustomerIoTreeGroup
              organizationSlug={organizationSlug}
              group={group}
              enabled={enabled}
              connected={connected}
              selectedIds={selection[group.kind]}
              actionSelection={actionSelection[group.kind]}
              disabled={disabled}
              onToggle={(id) => onToggle(group.kind, id)}
              onToggleAction={(resourceId, actionId, visibleActionIds) =>
                onToggleAction(group.kind, resourceId, actionId, visibleActionIds)
              }
            />
          </Box>
        ))}
      </Box>
    </ScrollArea>
  );
}
