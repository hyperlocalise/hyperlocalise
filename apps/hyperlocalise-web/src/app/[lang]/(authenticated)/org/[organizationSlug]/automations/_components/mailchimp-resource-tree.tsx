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
import { FormattedMessage, type MessageDescriptor } from "react-intl";
import { useEffect, useState } from "react";
import { CaretRightIcon, FileIcon, FolderIcon } from "@phosphor-icons/react";

import { List, ListItem } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { WorkspaceAutomationFormState } from "@/lib/agents/workspace-automation-view-model";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type {
  MailchimpLibrary,
  MailchimpLibraryItem,
  MailchimpLibraryUnsupportedItem,
} from "@/lib/mailchimp/list-library";
import { cn } from "@/lib/primitives/cn";
import { connectorSettingsMessages } from "./workspace-automation-connector-settings.messages";

export type MailchimpResourceKind = "campaign" | "template";

export type MailchimpTreeSelection = Record<MailchimpResourceKind, string[]>;

const TREE_ICON_CLASS = "size-4 shrink-0";

const GROUPS: Array<{
  kind: MailchimpResourceKind;
  label: MessageDescriptor;
  empty: MessageDescriptor;
  itemsKey: keyof Omit<MailchimpLibrary, "warnings" | "unsupportedTemplates">;
}> = [
  {
    kind: "campaign",
    label: connectorSettingsMessages.groupCampaigns,
    empty: connectorSettingsMessages.noMailchimpCampaigns,
    itemsKey: "campaigns",
  },
  {
    kind: "template",
    label: connectorSettingsMessages.groupTemplates,
    empty: connectorSettingsMessages.noMailchimpTemplates,
    itemsKey: "templates",
  },
];

export const MAILCHIMP_TREE_FIELDS: Record<
  MailchimpResourceKind,
  "mailchimpCampaignIds" | "mailchimpTemplateIds"
> = {
  campaign: "mailchimpCampaignIds",
  template: "mailchimpTemplateIds",
};

function withExtras(
  loaded: MailchimpLibraryItem[],
  selectedIds: string[],
  skipIds: ReadonlySet<string>,
): MailchimpLibraryItem[] {
  const byId = new Set(loaded.map((item) => item.id));
  return [
    ...loaded,
    ...selectedIds
      .filter((id) => !byId.has(id) && !skipIds.has(id))
      .map((id) => ({ id, name: id })),
  ];
}

export function pruneMailchimpTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: MailchimpResourceKind,
  idsToRemove: readonly string[],
): WorkspaceAutomationFormState {
  const field = MAILCHIMP_TREE_FIELDS[kind];
  const remove = new Set(idsToRemove);
  const nextIds = form[field].filter((id) => !remove.has(id));
  if (nextIds.length === form[field].length) {
    return form;
  }
  return { ...form, [field]: nextIds };
}

export function toggleMailchimpTreeSelection(
  form: WorkspaceAutomationFormState,
  kind: MailchimpResourceKind,
  id: string,
): WorkspaceAutomationFormState {
  const field = MAILCHIMP_TREE_FIELDS[kind];
  const ids = form[field];
  return {
    ...form,
    [field]: ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id],
  };
}

function MailchimpTreeGroup({
  group,
  items,
  unsupportedItems,
  connected,
  selectedIds,
  disabled,
  onToggle,
}: {
  group: (typeof GROUPS)[number];
  items: MailchimpLibraryItem[];
  unsupportedItems?: MailchimpLibraryUnsupportedItem[];
  connected: boolean;
  selectedIds: string[];
  disabled?: boolean;
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const unsupportedIds = new Set((unsupportedItems ?? []).map((item) => item.id));
  const visible = withExtras(items, selectedIds, unsupportedIds);
  const rowCount = items.length + (unsupportedItems?.length ?? 0);

  return (
    <Box paddingY="0.5u">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-2 py-1.5 text-start text-sm font-medium hover:bg-accent-muted"
        onClick={() => setOpen((value) => !value)}
        disabled={!connected}
      >
        <CaretRightIcon className={cn(TREE_ICON_CLASS, open ? "rotate-90" : "")} />
        <FolderIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />
        <Text tagName="span" size="inherit">
          <FormattedMessage {...group.label} />
        </Text>
        <Text tagName="span" tone="subtle" size="inherit">
          ({rowCount})
        </Text>
      </button>
      {open ? (
        <div className="ms-6 border-s ps-2">
          {visible.length === 0 && rowCount === 0 ? (
            <Box paddingX="1u" paddingY="0.5u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...group.empty} />
              </TypographyP>
            </Box>
          ) : (
            visible.map((resource) => {
              const checked = selectedIds.includes(resource.id);
              return (
                <Box
                  key={resource.id}
                  display="flex"
                  alignY="center"
                  spacing="1u"
                  paddingX="1u"
                  paddingY="0.5u"
                >
                  <Checkbox
                    checked={checked}
                    disabled={disabled || !connected}
                    onCheckedChange={() => onToggle(resource.id)}
                    aria-label={resource.name}
                  />
                  <FileIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />
                  <Text tagName="span" minWidth="0" lineClamp={1} size="small">
                    {resource.name}
                  </Text>
                </Box>
              );
            })
          )}
          {(unsupportedItems ?? []).map((resource) => (
            <Tooltip key={resource.id}>
              <TooltipTrigger
                render={
                  <Box
                    display="flex"
                    alignY="start"
                    spacing="1u"
                    paddingX="1u"
                    paddingY="0.5u"
                    textTone="subtle"
                  />
                }
              >
                <Checkbox checked={false} disabled aria-label={resource.name} />
                <FileIcon className={cn(TREE_ICON_CLASS, "opacity-50")} />
                <Text tagName="span" minWidth="0" size="small">
                  <Text tagName="span" display="block" lineClamp={1} size="inherit">
                    {resource.name}
                  </Text>
                  <Text tagName="span" display="block" size="xsmall" lineHeight="snug">
                    <FormattedMessage {...connectorSettingsMessages.dragAndDrop} />
                  </Text>
                </Text>
              </TooltipTrigger>
              <TooltipContent>{resource.reason}</TooltipContent>
            </Tooltip>
          ))}
        </div>
      ) : null}
    </Box>
  );
}

export function MailchimpResourceTree({
  organizationSlug,
  enabled,
  connected,
  selection,
  disabled,
  onToggle,
  onPruneSelection,
}: {
  organizationSlug: string;
  enabled: boolean;
  connected: boolean;
  selection: MailchimpTreeSelection;
  disabled?: boolean;
  onToggle: (kind: MailchimpResourceKind, id: string) => void;
  onPruneSelection?: (kind: MailchimpResourceKind, ids: string[]) => void;
}) {
  const { client: goSvcClient, loading: goSvcLoading } = useGoSvcClient();
  const libraryQuery = useQuery({
    queryKey: ["mailchimp-library", organizationSlug],
    enabled: enabled && !goSvcLoading,
    queryFn: async ({ signal }) => {
      const { library } = await goSvcClient.marketing.mailchimpLibrary(organizationSlug, {
        signal,
      });
      return library;
    },
  });

  useEffect(() => {
    const loaded = libraryQuery.data;
    if (!loaded || !onPruneSelection) {
      return;
    }
    const unsupportedTemplateIds = loaded.unsupportedTemplates.map((item) => item.id);
    const stale = selection.template.filter((id) => unsupportedTemplateIds.includes(id));
    if (stale.length > 0) {
      onPruneSelection("template", stale);
    }
  }, [libraryQuery.data, onPruneSelection, selection.template]);

  if (!connected) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.connectMailchimpFirst} />
      </TypographyP>
    );
  }

  if (libraryQuery.isLoading || (enabled && goSvcLoading)) {
    return <Skeleton shape="control" height={40} />;
  }

  if (libraryQuery.isError || !libraryQuery.data) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...connectorSettingsMessages.mailchimpContentLoadError} />
      </TypographyP>
    );
  }

  const library = libraryQuery.data;

  return (
    <Rows spacing="1u">
      <ScrollArea maxHeight="medium" frame="outline">
        <Box paddingY="0.5u">
          {GROUPS.map((group) => (
            <Box key={group.kind} paddingStart="2u">
              <MailchimpTreeGroup
                group={group}
                items={library[group.itemsKey]}
                unsupportedItems={
                  group.kind === "template" ? library.unsupportedTemplates : undefined
                }
                connected={connected}
                selectedIds={selection[group.kind]}
                disabled={disabled}
                onToggle={(id) => onToggle(group.kind, id)}
              />
            </Box>
          ))}
        </Box>
      </ScrollArea>
      {library.warnings.length > 0 ? (
        <List size="xsmall" tone="subtle" spacing="0.5u">
          {library.warnings.map((warning) => (
            <ListItem key={warning}>{warning}</ListItem>
          ))}
        </List>
      ) : null}
    </Rows>
  );
}
