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
import {
  BellIcon,
  CaretRightIcon,
  ChatTextIcon,
  EnvelopeIcon,
  FolderIcon,
  MegaphoneIcon,
  NewspaperIcon,
  PathIcon,
  ReceiptIcon,
} from "@phosphor-icons/react";
import { useState, type ReactNode } from "react";
import { FormattedMessage, useIntl, type MessageDescriptor } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Box } from "@/components/ui/layout/box";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Text, TypographyP } from "@/components/ui/typography";
import { cn } from "@/lib/primitives/cn";

import { choosingContentMessages as messages } from "./choosing-content.messages";
import { withSelectedItems, type ContentItem, type LoadedContent } from "./content-item";

export type CustomerIoContentKind = "broadcast" | "campaign" | "newsletter" | "transactional";

/** One message a campaign or broadcast sends. `language` is empty for the default one. */
export type CustomerIoAction = ContentItem & { type: string; language: string };

/** What the app needs to load and show the actions of one opened item. */
export type CustomerIoActionsRequest = {
  kind: CustomerIoContentKind;
  itemId: string;
  itemSelected: boolean;
  /** Undefined while every action of the item is selected. */
  selectedActionIds: string[] | undefined;
  disabled: boolean;
  onToggle: (actionId: string, visibleActionIds: string[]) => void;
};

const TREE_ICON_CLASS = "size-4 shrink-0";

const GROUPS: Array<{
  kind: CustomerIoContentKind;
  label: MessageDescriptor;
  loadError: MessageDescriptor;
  icon: typeof FolderIcon;
}> = [
  {
    kind: "broadcast",
    label: messages.groupBroadcasts,
    loadError: messages.broadcastsLoadError,
    icon: MegaphoneIcon,
  },
  {
    kind: "campaign",
    label: messages.groupCampaigns,
    loadError: messages.campaignsLoadError,
    icon: PathIcon,
  },
  {
    kind: "newsletter",
    label: messages.groupNewsletters,
    loadError: messages.newslettersLoadError,
    icon: NewspaperIcon,
  },
  {
    kind: "transactional",
    label: messages.groupTransactional,
    loadError: messages.transactionalLoadError,
    icon: ReceiptIcon,
  },
];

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

/** The actions of one opened item. */
export function CustomerIoActions({
  actions: loaded,
  itemSelected,
  selectedActionIds,
  disabled,
  onToggle,
}: {
  actions: LoadedContent<CustomerIoAction[]>;
} & Pick<
  CustomerIoActionsRequest,
  "itemSelected" | "selectedActionIds" | "disabled" | "onToggle"
>) {
  const intl = useIntl();

  if (loaded.status === "loading") {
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
        <FormattedMessage {...messages.loadingActions} />
      </Box>
    );
  }

  if (loaded.status === "failed") {
    return (
      <Box paddingY="0.5u" paddingStart="6u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.actionsLoadError} />
        </TypographyP>
      </Box>
    );
  }

  const actions = loaded.content;
  // Only default-language actions are selectable: import/push skip translated
  // variants, so showing them as tickable rows would be misleading.
  const sourceActions = actions.filter((action) => action.language.trim() === "");
  const hiddenTranslations = actions.length - sourceActions.length;
  if (sourceActions.length === 0) {
    return (
      <Box paddingY="0.5u" paddingStart="6u">
        <TypographyP size="small" tone="subtle">
          <FormattedMessage {...messages.noActions} />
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
            checked={itemSelected && (!selectedActionIds || selectedActionIds.includes(action.id))}
            disabled={disabled}
            onCheckedChange={() =>
              onToggle(
                action.id,
                sourceActions.map((item) => item.id),
              )
            }
            aria-label={intl.formatMessage(messages.selectItem, {
              name: action.name || action.id,
            })}
          />
          <ActionTypeIcon type={action.type} />
          <Text tagName="span" minWidth="0" lineClamp={1} size="small" tone="subtle">
            {action.name || action.id}
          </Text>
          <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
            <FormattedMessage {...messages.defaultLanguageAction} values={{ type: action.type }} />
          </Text>
        </Box>
      ))}
      {hiddenTranslations > 0 ? (
        <Box paddingY="0.5u" paddingStart="6u">
          <TypographyP size="small" tone="subtle">
            <FormattedMessage {...messages.hiddenVariants} values={{ count: hiddenTranslations }} />
          </TypographyP>
        </Box>
      ) : null}
    </>
  );
}

function CustomerIoContentGroup({
  group,
  loaded,
  connected,
  selectedIds,
  actionSelection,
  disabled,
  onToggle,
  onToggleAction,
  renderActions,
}: {
  group: (typeof GROUPS)[number];
  loaded: LoadedContent<ContentItem[]> | undefined;
  connected: boolean;
  selectedIds: string[];
  actionSelection: Record<string, string[]>;
  disabled?: boolean;
  onToggle: (id: string) => void;
  onToggleAction: (resourceId: string, actionId: string, visibleActionIds: string[]) => void;
  renderActions: (request: CustomerIoActionsRequest) => ReactNode;
}) {
  const intl = useIntl();
  const [expandedGroups, setExpandedGroups] = useState(false);
  const [expandedResources, setExpandedResources] = useState<Set<string>>(new Set());

  const GroupIcon = group.icon;
  const resources = withSelectedItems(
    loaded?.status === "ready" ? loaded.content : [],
    selectedIds,
  );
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
            expandedGroups ? messages.collapseItem : messages.expandItem,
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
        {loaded?.status === "ready" ? (
          <Text tagName="span" flexSize="fixed" size="xsmall" tone="subtle">
            {selectedCount > 0
              ? intl.formatMessage(messages.selectedCount, {
                  count: selectedCount,
                })
              : intl.formatNumber(resources.length)}
          </Text>
        ) : null}
      </Box>
      {expandedGroups ? (
        <Box paddingStart="2u">
          {loaded?.status === "loading" ? (
            <Box paddingStart="4u">
              <Skeleton shape="tile" height={6} />
            </Box>
          ) : loaded?.status === "failed" ? (
            <Box paddingY="0.5u" paddingStart="4u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...group.loadError} />
              </TypographyP>
            </Box>
          ) : resources.length === 0 ? (
            <Box paddingY="0.5u" paddingStart="4u">
              <TypographyP size="small" tone="subtle">
                <FormattedMessage {...messages.noneYet} />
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
                        expanded ? messages.collapseItem : messages.expandItem,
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
                      aria-label={intl.formatMessage(messages.selectItem, {
                        name: resource.name,
                      })}
                    />
                    <FolderIcon className={cn(TREE_ICON_CLASS, "text-muted-foreground")} />
                    <Text tagName="span" minWidth="0" lineClamp={1} size="small">
                      {resource.name}
                    </Text>
                  </Box>
                  {expanded
                    ? renderActions({
                        kind: group.kind,
                        itemId: resource.id,
                        itemSelected: checked,
                        selectedActionIds: actionSelection[resource.id],
                        disabled: disabled || !connected,
                        onToggle: (actionId, visibleActionIds) =>
                          onToggleAction(resource.id, actionId, visibleActionIds),
                      })
                    : null}
                </Box>
              );
            })
          )}
        </Box>
      ) : null}
    </Box>
  );
}

/** The messages in Customer.io, to choose which ones an automation translates. */
export function CustomerIoContent({
  lists,
  connected,
  selection,
  actionSelection,
  disabled,
  onToggle,
  onToggleAction,
  renderActions,
}: {
  /** Each kind loads on its own. A kind that isn't being loaded is left out. */
  lists: Partial<Record<CustomerIoContentKind, LoadedContent<ContentItem[]>>>;
  connected: boolean;
  selection: Record<CustomerIoContentKind, string[]>;
  /** The chosen actions of an item, by its id. An item that isn't here has all of them. */
  actionSelection: Record<CustomerIoContentKind, Record<string, string[]>>;
  disabled?: boolean;
  onToggle: (kind: CustomerIoContentKind, id: string) => void;
  onToggleAction: (
    kind: CustomerIoContentKind,
    itemId: string,
    actionId: string,
    visibleActionIds: string[],
  ) => void;
  /** Called for an item once it is opened. Return `CustomerIoActions` with what was loaded. */
  renderActions: (request: CustomerIoActionsRequest) => ReactNode;
}) {
  return (
    <ScrollArea maxHeight="medium" frame="outline">
      <Box paddingY="0.5u">
        {GROUPS.map((group) => (
          <Box key={group.kind} paddingStart="2u">
            <CustomerIoContentGroup
              group={group}
              loaded={lists[group.kind]}
              renderActions={renderActions}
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
