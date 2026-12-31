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
import { PlusIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";
import type { SimpleIcon } from "simple-icons";
import { siGoogle, siGoogleads, siGoogleanalytics, siLinear, siMeta } from "simple-icons";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { Box } from "@/components/ui/layout/box";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { propertyMenuMessages } from "@/components/ui/property-menu.messages";
import { Text } from "@/components/ui/typography";
import { AutomationIconTile } from "@/packages/automations/tracking-automations/automation-icon-tile";

import type { AutomationToolSettings } from "./automation-tool";
import type { AutomationConnections } from "./automation-connections";
import { automationEditorMessages as editorMessages } from "./automation-editor.messages";
import {
  AUTOMATION_TOOL_GROUPS,
  AUTOMATION_TOOLS,
  isToolConnected,
  ToolIcon,
  type AutomationToolDefinition,
} from "./automation-tools";
import { automationToolsMessages as messages } from "./automation-tools.messages";

const COMING_SOON_TOOLS: ReadonlyArray<{ id: string; name: string; icon?: SimpleIcon }> = [
  { id: "meta-ads-library", name: "Meta Ads Library", icon: siMeta },
  { id: "similarweb", name: "Similarweb" },
  { id: "google-serp-api", name: "Google SERP API", icon: siGoogle },
  { id: "google-ads-transparency", name: "Google Ads Transparency Center", icon: siGoogleads },
  { id: "google-search-console", name: "Google Search Console", icon: siGoogle },
  { id: "ga4", name: "GA4", icon: siGoogleanalytics },
  { id: "google-trends", name: "Google Trends", icon: siGoogle },
  { id: "linear", name: "Linear", icon: siLinear },
];

/** The list of all tools, in the groups they have in the automation. */
export function AddTool({
  connections,
  knowledgeAvailable,
  settings: { disabled, form, onChange, projectSourceLocale },
  onConnect,
}: {
  connections: AutomationConnections;
  /** The workspace has a guideline that automations may use. */
  knowledgeAvailable: boolean;
  settings: AutomationToolSettings;
  /** Goes to where a service is connected. */
  onConnect?: () => void;
}) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);

  /** Why a tool can't be added, or what adding it takes first. */
  function stateOf(tool: AutomationToolDefinition) {
    if (tool.isAdded(form)) return "added";
    if (tool.id === "guideline" && !knowledgeAvailable) return "enable_first";
    const connected = isToolConnected(tool, connections);
    if (connected === undefined) return "checking";
    if (!connected) return "connect";
    return tool.isBlocked?.(form) ? "separate" : "available";
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={<Button type="button" variant="ghost" size="sm" disabled={disabled} />}
      >
        <PlusIcon data-icon="inline-start" />
        <FormattedMessage {...editorMessages.addTool} />
      </PopoverTrigger>
      <PopoverContent align="start" width="2xl" padding="0">
        <Command>
          <CommandInput placeholder={intl.formatMessage(messages.searchTools)} />
          <CommandList aria-label={intl.formatMessage(messages.toolList)}>
            {AUTOMATION_TOOL_GROUPS.map((group) => (
              <CommandGroup key={group.id} heading={intl.formatMessage(group.title)}>
                <CommandItems
                  items={AUTOMATION_TOOLS.filter(
                    (tool) =>
                      tool.group === group.id &&
                      (tool.isAdded(form) || !connections.hiddenTools?.includes(tool.id)),
                  )}
                  search={(tool) => ({
                    label: intl.formatMessage(tool.name),
                    keywords: [intl.formatMessage(tool.description)],
                  })}
                >
                  {(tool) => {
                    const state = stateOf(tool);
                    return (
                      <CommandItem
                        key={tool.id}
                        value={tool.id}
                        disabled={state !== "available" && !(state === "connect" && onConnect)}
                        trailing={<ToolState state={state} />}
                        onSelect={() => {
                          setOpen(false);
                          if (state === "connect") {
                            onConnect?.();
                            return;
                          }
                          onChange(tool.add(form, { connections, projectSourceLocale }));
                        }}
                      >
                        <AutomationIconTile tone={tool.tone}>{tool.icon}</AutomationIconTile>
                        <Box tagName="span" minWidth="0" flexSize="grow">
                          <Text tagName="div" size="small">
                            {intl.formatMessage(tool.name)}
                          </Text>
                          <Text tagName="div" size="xsmall" tone="subtle" wrapStyle="pretty">
                            {intl.formatMessage(tool.description)}
                          </Text>
                        </Box>
                      </CommandItem>
                    );
                  }}
                </CommandItems>
              </CommandGroup>
            ))}
            <CommandGroup heading={intl.formatMessage(editorMessages.comingSoon)}>
              <CommandItems items={COMING_SOON_TOOLS} search={({ name }) => ({ label: name })}>
                {({ id, name, icon }) => (
                  <CommandItem key={id} value={id} disabled>
                    <ToolIcon icon={icon} />
                    {name}
                  </CommandItem>
                )}
              </CommandItems>
            </CommandGroup>
          </CommandList>
          <CommandEmpty>
            <FormattedMessage {...propertyMenuMessages.empty} />
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

const STATE_WORDS = {
  added: editorMessages.addedShortcut,
  enable_first: editorMessages.enableKnowledgeFirstShortcut,
  separate: editorMessages.useSeparateAutomation,
  connect: messages.connect,
} as const;

function ToolState({ state }: { state: keyof typeof STATE_WORDS | "available" | "checking" }) {
  if (state === "available" || state === "checking") return null;
  return (
    <Box tagName="span" flexSize="fixed" pushToEnd>
      <Text
        tagName="span"
        size={state === "connect" ? "small" : "xsmall"}
        weight={state === "connect" ? "medium" : "regular"}
        tone={state === "connect" ? "primary" : "subtle"}
      >
        <FormattedMessage {...STATE_WORDS[state]} />
      </Text>
    </Box>
  );
}
