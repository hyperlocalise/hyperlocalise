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
import type { ComponentProps } from "react";

import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

type DivProps = WithoutStyling<ComponentProps<"div">>;

/** The messages of a conversation, oldest first. */
export function MessageGroup(props: DivProps) {
  return <div {...withoutLayoutOverrides(props)} className="flex min-w-0 flex-col gap-6" />;
}

/**
 * One message in a conversation, from a person or an assistant. For comments in a list of records,
 * use `List`. For an event between messages, use `Marker`.
 */
export function Message({
  align = "start",
  ...props
}: DivProps & {
  /** `end` for the reader's own messages. They leave some room at the start of the row. */
  align?: "start" | "end";
}) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-align={align}
      data-slot="message"
      className={cn(
        "group/message relative flex w-full min-w-0 gap-2 text-sm",
        align === "end" && "ms-auto max-w-[85%] flex-row-reverse",
      )}
    />
  );
}

/** Beside the first line of the message. Holds an `Avatar`, or a logo. */
export function MessageAvatar(props: DivProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="message-avatar"
      className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-muted text-xs"
    />
  );
}

export function MessageContent(props: DivProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="message-content"
      className="flex w-full min-w-0 flex-col gap-2.5 leading-6 wrap-break-word group-data-[align=end]/message:w-auto group-data-[align=end]/message:items-end"
    />
  );
}

/** The filled shape around a short message. Blue at the end, grey at the start. */
export function MessageBubble(props: DivProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="message-bubble"
      className="w-fit max-w-full rounded-2xl bg-muted px-4 py-3 group-data-[align=end]/message:bg-primary-solid group-data-[align=end]/message:text-primary-foreground"
    />
  );
}

export function MessageHeader(props: DivProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="message-header"
      className="flex max-w-full min-w-0 items-center text-xs font-medium wrap-anywhere text-muted-foreground"
    />
  );
}

/** Under the message: when it was sent, and before that a `MessageReaction` on the bubble's edge. */
export function MessageFooter(props: DivProps) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="message-footer"
      className="flex max-w-full min-w-0 items-center gap-2 text-xs font-medium wrap-anywhere text-muted-foreground group-data-[align=end]/message:w-full group-data-[align=end]/message:justify-end *:data-[slot=message-reaction]:ms-3 *:data-[slot=message-reaction]:me-auto *:data-[slot=message-reaction]:-mt-4.5 *:data-[slot=message-reaction]:self-start"
    />
  );
}
