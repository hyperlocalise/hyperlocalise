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
import { useQuery } from "@tanstack/react-query";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";
import { useState } from "react";
import { CaretRightIcon, FileIcon, FolderIcon } from "@phosphor-icons/react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import type { HubspotLibrary, MarketingLibraryItem } from "@/lib/go-svc/go-svc-marketing-api";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { HubspotResourceKind } from "@/lib/hubspot/constants";
import { cn } from "@/lib/primitives/cn";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export type HubspotTreeSelection = Record<HubspotResourceKind, string[]>;

const TREE_ICON_CLASS = "size-4 shrink-0";

const GROUPS: Array<{
  kind: HubspotResourceKind;
  label: MessageDescriptor;
  itemsKey: keyof Omit<HubspotLibrary, "warnings">;
}> = [
  { kind: "email", label: connectorSettingsMessages.groupEmails, itemsKey: "emails" },
  { kind: "blog", label: connectorSettingsMessages.groupBlogPosts, itemsKey: "blogPosts" },
  { kind: "form", label: connectorSettingsMessages.groupForms, itemsKey: "forms" },
];

export const HUBSPOT_TREE_FIELDS: Record<
  HubspotResourceKind,
  | "hubspotEmailIds"
  | "hubspotFormIds"
  | "hubspotBlogPostIds"
  | "hubspotLandingPageIds"
  | "hubspotWebsitePageIds"
  | "hubspotMessageTemplateIds"
> = {
  email: "hubspotEmailIds",
  form: "hubspotFormIds",
  blog: "hubspotBlogPostIds",
  "landing-page": "hubspotLandingPageIds",
  "website-page": "hubspotWebsitePageIds",
  "message-template": "hubspotMessageTemplateIds",
};

function withExtras(loaded: MarketingLibraryItem[], selectedIds: string[]): MarketingLibraryItem[] {
  const byId = new Set(loaded.map((item) => item.id));
  return [...loaded, ...selectedIds.filter((id) => !byId.has(id)).map((id) => ({ id, name: id }))];
}

export function toggleHubspotTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: HubspotResourceKind,
  id: string,
): WorkspaceAutomationFormState {
  const field = HUBSPOT_TREE_FIELDS[kind];
  const ids = form[field];
  return {
    ...form,
    [field]: ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
  };
}

function HubspotTreeGroup({
  group,
  items,
  connected,
  selectedIds,
  disabled,
  onToggle,
}: {
  group: (typeof GROUPS)[number];
  items: MarketingLibraryItem[];
  connected: boolean;
  selectedIds: string[];
  disabled?: boolean;
  onToggle: (id: string) => void;
}) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(true);
  const resources = withExtras(items, selectedIds);
  const selectedCount = resources.filter((item) => selectedIds.includes(item.id)).length;

  return (
    <Box>
      <Box display="flex" alignY="center" spacing="1u" paddingY="0.5u">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          onClick={() => setExpanded((open) => !open)}
          aria-expanded={expanded}
          aria-label={intl.formatMessage(
            expanded
              ? connectorSettingsMessages.collapseItem
              : connectorSettingsMessages.expandItem,
            { name: intl.formatMessage(group.label) },
          )}
        >
          <CaretRightIcon className={cn("size-4 transition-transform", expanded && "rotate-90")} />
        </Button>
        <FolderIcon className={TREE_ICON_CLASS} weight="fill" />
        <Text tagName="span" minWidth="0" lineClamp={1} size="small" weight="medium">
          <FormattedMessage {...group.label} />
        </Text>
        <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
          {selectedCount > 0
            ? intl.formatMessage(connectorSettingsMessages.selectedCount, { count: selectedCount })
            : intl.formatNumber(resources.length)}
        </Text>
      </Box>
      {expanded ? (
        <Box paddingStart="2u">
          {resources.length === 0 ? (
            <Box paddingY="0.5u" paddingStart="4u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...connectorSettingsMessages.noneYet} />
              </TypographyP>
            </Box>
          ) : (
            resources.map((resource) => {
              const checked = selectedIds.includes(resource.id);
              return (
                <Box
                  key={resource.id}
                  display="flex"
                  alignY="center"
                  spacing="1u"
                  paddingY="0.5u"
                  paddingStart="4u"
                >
                  <Checkbox
                    checked={checked}
                    disabled={disabled || !connected}
                    onCheckedChange={() => onToggle(resource.id)}
                    aria-label={intl.formatMessage(connectorSettingsMessages.selectItem, {
                      name: resource.name,
                    })}
                  />
                  <FileIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />
                  <Text tagName="span" minWidth="0" lineClamp={1} size="small">
                    {resource.name}
                  </Text>
                </Box>
              );
            })
          )}
        </Box>
      ) : null}
    </Box>
  );
}

export function HubspotResourceTree({
  organizationSlug,
  enabled,
  connected,
  selection,
  disabled,
  onToggle,
}: {
  organizationSlug: string;
  enabled: boolean;
  connected: boolean;
  selection: HubspotTreeSelection;
  disabled?: boolean;
  onToggle: (kind: HubspotResourceKind, id: string) => void;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryQuery = useQuery({
    queryKey: ["hubspot-library", organizationSlug],
    enabled: enabled && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { library } = await goSvcClient.marketing.hubspotLibrary(organizationSlug, { signal });
      return library;
    },
  });

  if (!connected) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.connectHubspotFirst} />
      </TypographyP>
    );
  }

  if (libraryQuery.isLoading || (enabled && goSvcLoading)) {
    return <Skeleton shape="control" height={40} />;
  }

  if (libraryQuery.isError || !libraryQuery.data) {
    const { error } = libraryQuery;
    const mustReconnect =
      error instanceof GoSvcClientError && error.code === "hubspot_pipes_needs_reauthorization";
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage
          {...(mustReconnect
            ? connectorSettingsMessages.hubspotContentReconnect
            : connectorSettingsMessages.hubspotContentLoadError)}
        />
      </TypographyP>
    );
  }

  const library = libraryQuery.data;

  return (
    <ScrollArea maxHeight="medium" frame="outline">
      <Box paddingY="0.5u">
        {GROUPS.map((group) => (
          <Box key={group.kind} paddingStart="2u">
            <HubspotTreeGroup
              group={group}
              items={library[group.itemsKey]}
              connected={connected}
              selectedIds={selection[group.kind]}
              disabled={disabled}
              onToggle={(id) => onToggle(group.kind, id)}
            />
          </Box>
        ))}
      </Box>
    </ScrollArea>
  );
}
