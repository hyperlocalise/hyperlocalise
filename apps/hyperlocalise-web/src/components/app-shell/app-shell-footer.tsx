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
import { useCallback } from "react";

import type { InboxCurrentUser } from "@/packages/inbox/following-conversations/conversation";
import {
  ChatDockBridge,
  ChatDockFooterControls,
  ChatDockPanelHost,
} from "@/components/app-shell/chat-dock/chat-dock";
import { ChatDockErrorBoundary } from "@/components/app-shell/chat-dock/chat-dock-error-boundary";
import { useAppShellStore } from "@/components/app-shell/store/app-shell-store-context";
import { AiCreditFooterControl } from "@/components/billing/plan-usage-summary";
import { Box } from "@/components/ui/layout/box";
import { Row } from "@/components/ui/layout/row";

import { HelpMenu } from "./help-menu";

/**
 * The bar at the bottom of every page. In the content editor its start is about the open file, which
 * the editor fills in, and what belongs to the workspace is at the end.
 */
export function AppShellFooter({
  organizationSlug,
  showPlan,
  isContentEditor = false,
  currentUser,
}: {
  organizationSlug: string;
  showPlan: boolean;
  isContentEditor?: boolean;
  currentUser?: InboxCurrentUser;
}) {
  const store = useAppShellStore();
  const slotRef = useCallback(
    (element: HTMLDivElement | null) => store.setFooterFileSlot(element),
    [store],
  );
  const showChatDock = Boolean(organizationSlug && currentUser);

  return (
    <footer className="fixed inset-x-0 bottom-0 z-docked flex flex-col bg-sidebar">
      {showChatDock ? <ChatDockBridge organizationSlug={organizationSlug} /> : null}
      {showChatDock && currentUser ? (
        <ChatDockErrorBoundary organizationSlug={organizationSlug}>
          <ChatDockPanelHost organizationSlug={organizationSlug} currentUser={currentUser} />
        </ChatDockErrorBoundary>
      ) : null}

      <div className="h-(--app-shell-plan-footer-height) shrink-0">
        <Box
          display="flex"
          height="full"
          width="full"
          alignY="center"
          alignX="spaceBetween"
          spacing="1u"
          paddingStart={isContentEditor ? "1u" : "2u"}
          paddingEnd="1.5u"
        >
          {isContentEditor ? (
            <Box ref={slotRef} display="flex" flexSize="grow" height="full" minWidth="0" />
          ) : (
            <Box flexSize="fixed">
              {showPlan ? <AiCreditFooterControl organizationSlug={organizationSlug} /> : null}
            </Box>
          )}
          <Row spacing="0.5u" alignY="center" alignX="end" width="auto" minWidth="0">
            {isContentEditor && showPlan ? (
              <Box hideBelow="extraLarge">
                <AiCreditFooterControl organizationSlug={organizationSlug} showMeter={false} />
              </Box>
            ) : null}
            {showChatDock ? <ChatDockFooterControls organizationSlug={organizationSlug} /> : null}
            {organizationSlug ? (
              <Box hideBelow="medium">
                <HelpMenu organizationSlug={organizationSlug} />
              </Box>
            ) : null}
          </Row>
        </Box>
      </div>
    </footer>
  );
}
