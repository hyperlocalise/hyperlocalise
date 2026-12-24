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
import { observer } from "mobx-react-lite";
import { XIcon, ChatCircleIcon } from "@phosphor-icons/react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/primitives/cn";
import { FooterLabel } from "@/components/app-shell/footer-label";
import { AiFeatureAction } from "@/components/billing/ai-feature-action";
import { Text } from "@/components/ui/typography";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { chatDockMessages } from "./chat-dock.messages";
import type { ChatDockTab } from "./store/chat-dock-store";

export const ChatDockTabBar = observer(function ChatDockTabBar({
  tabs,
  activeTabId,
  onSelectTab,
  onCloseTab,
  onNewTab,
  organizationSlug,
}: {
  tabs: ChatDockTab[];
  activeTabId: string | null;
  onSelectTab: (tabId: string) => void;
  onCloseTab: (tabId: string) => void;
  onNewTab: () => void;
  organizationSlug: string;
}) {
  const intl = useIntl();

  return (
    <div
      className="flex min-w-0 max-w-md items-center gap-1"
      role="group"
      aria-label={intl.formatMessage(chatDockMessages.tabListAriaLabel)}
    >
      <div className="flex min-w-0 items-center gap-1 overflow-x-auto overscroll-x-contain">
        {tabs.map((tab) => {
          const selected = tab.id === activeTabId;
          return (
            <div
              key={tab.id}
              className={cn(
                "group relative flex max-w-40 shrink-0 items-center gap-1 rounded-md border pe-1 text-xs transition-colors duration-feedback",
                selected
                  ? "border-border bg-muted text-foreground"
                  : "border-transparent text-muted-foreground hover:bg-accent-muted hover:text-foreground",
              )}
            >
              <button
                type="button"
                aria-current={selected ? "true" : undefined}
                className="flex min-w-0 flex-1 items-center gap-1.5 self-stretch rounded-sm ps-4 py-1 text-start active:opacity-70 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ring select-none"
                onClick={() => onSelectTab(tab.id)}
              >
                {tab.isStreaming ? (
                  <span
                    role="img"
                    className="absolute start-1.5 size-1.5 motion-safe:animate-pulse rounded-full bg-success-solid"
                    aria-label={intl.formatMessage(chatDockMessages.streaming)}
                  />
                ) : null}
                <Tooltip whenTruncated>
                  <TooltipTrigger render={<Text tagName="span" lineClamp={1} size="inherit" />}>
                    {tab.title}
                  </TooltipTrigger>
                  <TooltipContent>{tab.title}</TooltipContent>
                </Tooltip>
              </button>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="size-5 opacity-70 group-hover:opacity-100 focus-visible:opacity-100"
                aria-label={intl.formatMessage(chatDockMessages.closeTab)}
                onClick={(event) => {
                  event.stopPropagation();
                  onCloseTab(tab.id);
                }}
              >
                <XIcon className="size-3" />
              </Button>
            </div>
          );
        })}
      </div>

      <AiFeatureAction organizationSlug={organizationSlug} variant="ghost">
        <Button
          type="button"
          variant="ghost"
          aria-label={intl.formatMessage(chatDockMessages.newChat)}
          onClick={onNewTab}
        >
          <ChatCircleIcon data-icon="inline-start" />
          <FooterLabel hideBelow="small">
            <FormattedMessage {...chatDockMessages.newChat} />
          </FooterLabel>
        </Button>
      </AiFeatureAction>
    </div>
  );
});
