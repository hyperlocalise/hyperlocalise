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
import { useState } from "react";
import { FileIcon, FolderIcon } from "@phosphor-icons/react";

import { DisclosureIcon } from "@/components/ui/app-icons";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";
import { Text, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { withSelectedItems, type ContentItem, type LoadedContent } from "./content-item";

export type HubspotContentKind = "email" | "form" | "blog";

/** What HubSpot has to translate. */
export type HubspotContentLists = {
  emails: ContentItem[];
  forms: ContentItem[];
  blogPosts: ContentItem[];
};

const TREE_ICON_CLASS = "size-4 shrink-0";

const GROUPS: Array<{
  kind: HubspotContentKind;
  label: MessageDescriptor;
  itemsKey: keyof HubspotContentLists;
}> = [
  { kind: "email", label: messages.groupEmails, itemsKey: "emails" },
  { kind: "blog", label: messages.groupBlogPosts, itemsKey: "blogPosts" },
  { kind: "form", label: messages.groupForms, itemsKey: "forms" },
];

function HubspotContentGroup({
  group,
  items,
  connected,
  selectedIds,
  disabled,
  onToggle,
}: {
  group: (typeof GROUPS)[number];
  items: ContentItem[];
  connected: boolean;
  selectedIds: string[];
  disabled?: boolean;
  onToggle: (id: string) => void;
}) {
  const intl = useIntl();
  const [expanded, setExpanded] = useState(true);
  const resources = withSelectedItems(items, selectedIds);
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
          aria-label={intl.formatMessage(expanded ? messages.collapseItem : messages.expandItem, {
            name: intl.formatMessage(group.label),
          })}
        >
          <DisclosureIcon open={expanded} className="size-4" />
        </Button>
        <FolderIcon className={TREE_ICON_CLASS} weight="fill" />
        <Text tagName="span" minWidth="0" lineClamp={1} size="small" weight="medium">
          <FormattedMessage {...group.label} />
        </Text>
        <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
          {selectedCount > 0
            ? intl.formatMessage(messages.selectedCount, { count: selectedCount })
            : intl.formatNumber(resources.length)}
        </Text>
      </Box>
      {expanded ? (
        <Box paddingStart="2u">
          {resources.length === 0 ? (
            <Box paddingY="0.5u" paddingStart="4u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.noneYet} />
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
                    aria-label={intl.formatMessage(messages.selectItem, {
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

/** The emails, blog posts and forms in HubSpot, to choose which ones an automation translates. */
export function HubspotContent({
  library,
  connected,
  mustReconnect = false,
  selection,
  disabled,
  onToggle,
}: {
  library: LoadedContent<HubspotContentLists>;
  connected: boolean;
  /** HubSpot refused the connection, so trying again won't help. */
  mustReconnect?: boolean;
  selection: Record<HubspotContentKind, string[]>;
  disabled?: boolean;
  onToggle: (kind: HubspotContentKind, id: string) => void;
}) {
  if (!connected) {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage {...messages.connectHubspotFirst} />
      </TypographyP>
    );
  }

  if (library.status === "loading") {
    return <Skeleton shape="control" height={40} />;
  }

  if (library.status === "failed") {
    return (
      <TypographyP size="small" tone="subtle">
        <FormattedMessage
          {...(mustReconnect ? messages.hubspotContentReconnect : messages.hubspotContentLoadError)}
        />
      </TypographyP>
    );
  }

  return (
    <ScrollArea maxHeight="medium" frame="outline">
      <Box paddingY="0.5u">
        {GROUPS.map((group) => (
          <Box key={group.kind} paddingStart="2u">
            <HubspotContentGroup
              group={group}
              items={library.content[group.itemsKey]}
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
