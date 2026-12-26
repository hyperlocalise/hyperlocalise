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
import { ArrowDownIcon } from "@phosphor-icons/react";
import {
  MessageScroller as MessageScrollerPrimitive,
  useMessageScroller,
  useMessageScrollerScrollable,
  useMessageScrollerVisibility,
} from "@shadcn/react/message-scroller";
import type { ComponentProps } from "react";
import { FormattedMessage } from "react-intl";

import { cn } from "@/lib/primitives/cn";
import { type Button, buttonVariants } from "@/components/ui/button";
import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { messageScrollerMessages } from "@/components/ui/message-scroller.messages";

export function MessageScrollerProvider(
  props: ComponentProps<typeof MessageScrollerPrimitive.Provider>,
) {
  return <MessageScrollerPrimitive.Provider {...props} />;
}

/**
 * Keeps a conversation at its latest message, until the reader scrolls away. It goes in a
 * `MessageScrollerProvider`. For anything that isn't a conversation, use `ScrollArea`.
 */
export function MessageScroller(
  props: WithoutStyling<ComponentProps<typeof MessageScrollerPrimitive.Root>>,
) {
  return (
    <MessageScrollerPrimitive.Root
      {...withoutLayoutOverrides(props)}
      data-slot="message-scroller"
      className="group/message-scroller relative flex size-full min-h-0 flex-1 flex-col overflow-hidden"
    />
  );
}

export function MessageScrollerViewport(
  props: WithoutStyling<ComponentProps<typeof MessageScrollerPrimitive.Viewport>>,
) {
  return (
    <MessageScrollerPrimitive.Viewport
      {...withoutLayoutOverrides(props)}
      data-slot="message-scroller-viewport"
      className="size-full min-h-0 min-w-0 overflow-y-auto overscroll-contain contain-content"
    />
  );
}

/** The messages, in a centred column with the space around and between them built in. */
export function MessageScrollerContent(
  props: WithoutStyling<ComponentProps<typeof MessageScrollerPrimitive.Content>>,
) {
  return (
    <MessageScrollerPrimitive.Content
      {...withoutLayoutOverrides(props)}
      data-slot="message-scroller-content"
      className="mx-auto flex h-max min-h-full w-full max-w-4xl flex-col gap-4 px-4 py-5 sm:px-6"
    />
  );
}

export function MessageScrollerItem({
  scrollAnchor = false,
  ...props
}: WithoutStyling<ComponentProps<typeof MessageScrollerPrimitive.Item>>) {
  return (
    <MessageScrollerPrimitive.Item
      {...withoutLayoutOverrides(props)}
      data-slot="message-scroller-item"
      scrollAnchor={scrollAnchor}
      className="min-w-0 shrink-0 [contain-intrinsic-size:auto_10rem] [content-visibility:auto]"
    />
  );
}

export function MessageScrollerButton({
  children,
  direction = "end",
  render,
  size = "icon-sm",
  variant = "secondary",
  ...props
}: WithoutStyling<ComponentProps<typeof MessageScrollerPrimitive.Button>> &
  Pick<ComponentProps<typeof Button>, "size" | "variant">) {
  return (
    <MessageScrollerPrimitive.Button
      {...withoutLayoutOverrides(props)}
      data-direction={direction}
      data-size={size}
      data-slot="message-scroller-button"
      data-variant={variant}
      direction={direction}
      className={cn(
        buttonVariants({ size, variant }),
        "absolute inset-s-1/2 -translate-x-1/2 rtl:translate-x-1/2 border-border bg-background text-foreground transition-[translate,scale,opacity] duration-move ease-out-quint hover:bg-muted hover:text-foreground data-[active=false]:pointer-events-none data-[active=false]:scale-95 data-[active=false]:opacity-0 data-[active=false]:duration-exit data-[active=true]:translate-y-0 data-[active=true]:scale-100 data-[active=true]:opacity-100 data-[direction=end]:bottom-4 data-[direction=end]:data-[active=false]:translate-y-full data-[direction=start]:top-4 data-[direction=start]:data-[active=false]:-translate-y-full data-[direction=start]:[&_svg]:rotate-180",
      )}
      render={render}
    >
      {children ?? (
        <>
          <ArrowDownIcon />
          <span className="sr-only">
            {direction === "end" ? (
              <FormattedMessage {...messageScrollerMessages.scrollToEnd} />
            ) : (
              <FormattedMessage {...messageScrollerMessages.scrollToStart} />
            )}
          </span>
        </>
      )}
    </MessageScrollerPrimitive.Button>
  );
}

export { useMessageScroller, useMessageScrollerScrollable, useMessageScrollerVisibility };
