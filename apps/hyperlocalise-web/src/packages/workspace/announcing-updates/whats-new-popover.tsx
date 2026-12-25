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
import { ArrowSquareOutIcon, MegaphoneIcon } from "@phosphor-icons/react";
import { useState, type ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import { Button } from "@/components/ui/button";
import { Box } from "@/components/ui/layout/box";
import { Popover, PopoverContent, PopoverTitle, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { StatusDot } from "@/components/ui/status-dot";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";

import {
  announcingUpdatesMessages as messages,
  audienceMessages,
} from "./announcing-updates.messages";
import type { ShownUpdate, UpdateAudience } from "./product-update";
import { WhatsNewList, type UpdateLinkRenderer } from "./whats-new-list";

/** Whether the pointer did it. A key press on a button or link is a click with no count. */
function isPointerPress(event: Event | undefined) {
  return event instanceof MouseEvent && (event.type !== "click" || event.detail > 0);
}

/**
 * The What's new button of the bottom bar, and its list. A dot shows that something in the list is
 * new to this person. It never opens by itself.
 */
export function WhatsNewPopover({
  audience,
  updates,
  hasUnread,
  releaseNotesLink,
  renderLink,
  onOpen,
}: {
  audience: UpdateAudience;
  updates: readonly ShownUpdate[];
  hasUnread: boolean;
  /** The link to every release note, without its text. */
  releaseNotesLink: ReactElement;
  renderLink: UpdateLinkRenderer;
  /** The list was opened, so everything in it counts as seen. */
  onOpen: () => void;
}) {
  const [open, setOpen] = useState(false);
  // Opened or closed from the keyboard, it doesn't animate.
  const [byPointer, setByPointer] = useState(false);

  return (
    <Popover
      open={open}
      onOpenChange={(nextOpen, { event }) => {
        setByPointer(isPointerPress(event));
        setOpen(nextOpen);
        if (nextOpen) onOpen();
      }}
    >
      <PopoverTrigger
        render={
          <Button variant="quiet" size="compact">
            <MegaphoneIcon data-icon="inline-start" />
            <VisuallyHidden below="small">
              <FormattedMessage {...messages.title} />
            </VisuallyHidden>
            {hasUnread ? (
              <>
                <StatusDot tone="primary" />
                <VisuallyHidden>
                  <FormattedMessage {...messages.hasUnread} />
                </VisuallyHidden>
              </>
            ) : null}
          </Button>
        }
      />
      <PopoverContent
        width="2xl"
        side="top"
        align="end"
        padding="0"
        spacing="0"
        overflow="hidden"
        animated={byPointer}
        // Not on the first update, where Enter would leave the page.
        initialFocus="content"
      >
        <Box
          display="flex"
          flexSize="fixed"
          alignX="spaceBetween"
          alignY="center"
          spacing="1u"
          paddingX="2u"
          paddingY="1.5u"
        >
          <PopoverTitle>
            <FormattedMessage {...messages.title} />
          </PopoverTitle>
          <Text size="xsmall" tone="subtle">
            <FormattedMessage {...audienceMessages[audience]} />
          </Text>
        </Box>
        <Separator />
        <ScrollArea overscroll="contain" tabStop={false}>
          <WhatsNewList
            updates={updates}
            renderLink={renderLink}
            onOpenUpdate={({ nativeEvent }) => {
              setByPointer(isPointerPress(nativeEvent));
              setOpen(false);
            }}
          />
        </ScrollArea>
        <Separator />
        <Box display="flex" flexSize="fixed" padding="1u">
          <Button variant="quiet" size="compact" render={releaseNotesLink}>
            <ArrowSquareOutIcon data-icon="inline-start" />
            <FormattedMessage {...messages.allReleaseNotes} />
          </Button>
        </Box>
      </PopoverContent>
    </Popover>
  );
}
