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
import { FormattedMessage, type MessageDescriptor } from "react-intl";
import { useState } from "react";
import { FileIcon, FolderIcon } from "@phosphor-icons/react";

import { DisclosureIcon } from "@/components/ui/app-icons";
import { List, ListItem } from "@/components/ui/list";
import { Rows } from "@/components/ui/layout/rows";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { withSelectedItems, type ContentItem, type LoadedContent } from "./content-item";

export type MailchimpContentKind = "campaign" | "template";

/** What Mailchimp has to translate, and what it can't hand over. */
export type MailchimpContentLists = {
  campaigns: ContentItem[];
  templates: ContentItem[];
  unsupportedTemplates: Array<ContentItem & { reason: string }>;
  warnings: string[];
};

const TREE_ICON_CLASS = "size-4 shrink-0";

const GROUPS: Array<{
  kind: MailchimpContentKind;
  label: MessageDescriptor;
  empty: MessageDescriptor;
  itemsKey: "campaigns" | "templates";
}> = [
  {
    kind: "campaign",
    label: messages.groupCampaigns,
    empty: messages.noMailchimpCampaigns,
    itemsKey: "campaigns",
  },
  {
    kind: "template",
    label: messages.groupTemplates,
    empty: messages.noMailchimpTemplates,
    itemsKey: "templates",
  },
];

function MailchimpContentGroup({
  group,
  items,
  unsupportedItems,
  connected,
  selectedIds,
  disabled,
  onToggle,
}: {
  group: (typeof GROUPS)[number];
  items: ContentItem[];
  unsupportedItems?: MailchimpContentLists["unsupportedTemplates"];
  connected: boolean;
  selectedIds: string[];
  disabled?: boolean;
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState(true);
  const unsupportedIds = new Set((unsupportedItems ?? []).map((item) => item.id));
  const visible = withSelectedItems(items, selectedIds, unsupportedIds);
  const rowCount = items.length + (unsupportedItems?.length ?? 0);

  return (
    <Box paddingY="0.5u">
      <button
        type="button"
        className="flex w-full items-center gap-2 px-2 py-1.5 text-start text-sm font-medium pointer-coarse:min-h-11 hover:bg-accent-muted"
        onClick={() => setOpen((value) => !value)}
        disabled={!connected}
      >
        <DisclosureIcon open={open} className={TREE_ICON_CLASS} />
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
                <FileIcon className={cn(TREE_ICON_CLASS, "text-subtle-foreground")} />
                <Text tagName="span" minWidth="0" size="small">
                  <Text tagName="span" display="block" lineClamp={1} size="inherit">
                    {resource.name}
                  </Text>
                  <Text tagName="span" display="block" size="xsmall" lineHeight="snug">
                    <FormattedMessage {...messages.dragAndDrop} />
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

/** The campaigns and templates in Mailchimp, to choose which ones an automation translates. */
export function MailchimpContent({
  library: loaded,
  connected,
  selection,
  disabled,
  onToggle,
}: {
  library: LoadedContent<MailchimpContentLists>;
  connected: boolean;
  selection: Record<MailchimpContentKind, string[]>;
  disabled?: boolean;
  onToggle: (kind: MailchimpContentKind, id: string) => void;
}) {
  if (!connected) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.connectMailchimpFirst} />
      </TypographyP>
    );
  }

  if (loaded.status === "loading") {
    return <Skeleton shape="control" height={40} />;
  }

  if (loaded.status === "failed") {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.mailchimpContentLoadError} />
      </TypographyP>
    );
  }

  const library = loaded.content;

  return (
    <Rows spacing="1u">
      <ScrollArea maxHeight="medium" frame="outline">
        <Box paddingY="0.5u">
          {GROUPS.map((group) => (
            <Box key={group.kind} paddingStart="2u">
              <MailchimpContentGroup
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
