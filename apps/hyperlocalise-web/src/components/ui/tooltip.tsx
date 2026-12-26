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
import * as React from "react";
import * as SDK from "@ui-sdk/react/tooltip";

import { PopoutDocumentContext } from "@/components/ui/popout-document";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";

/** Long enough that crossing a control on the way elsewhere opens nothing. */
const TOOLTIP_DELAY_MS = 400;

const TooltipDelayContext = React.createContext(TOOLTIP_DELAY_MS);
const TooltipMountedContext = React.createContext(false);

/**
 * Sets the hover delay for the app. Mount it once, at the root: tooltips already group on their
 * own, so once one is open its neighbours open at once.
 */
function TooltipProvider({
  delay = TOOLTIP_DELAY_MS,
  children,
}: {
  delay?: number;
  children?: React.ReactNode;
}) {
  return <TooltipDelayContext value={delay}>{children}</TooltipDelayContext>;
}

const CUT_ANCESTOR_LEVELS = 3;

/** Whether an ellipsis or a line clamp hides part of this element's text. */
function cutsText(element: Element) {
  const { textOverflow, webkitLineClamp } = getComputedStyle(element);
  if (textOverflow !== "ellipsis" && !Number.parseInt(webkitLineClamp, 10)) return false;
  return element.scrollWidth > element.clientWidth || element.scrollHeight > element.clientHeight;
}

/** Whether text is cut in the hovered or focused trigger, or in what holds it, such as a table cell. */
function isTruncated(target: EventTarget | null | undefined) {
  if (!(target instanceof Element)) return false;
  if ([target, ...target.querySelectorAll("*")].some(cutsText)) return true;
  let ancestor = target.parentElement;
  for (let level = 0; ancestor && level < CUT_ANCESTOR_LEVELS; level++) {
    if (cutsText(ancestor)) return true;
    ancestor = ancestor.parentElement;
  }
  return false;
}

type TooltipProps = SDK.TooltipProps & {
  /** Opens only while the trigger's text is cut off. For a tooltip that repeats that text in full. */
  whenTruncated?: boolean;
};

/**
 * A few words about a control, shown when it is pointed at or focused. Touch screens don't show it,
 * so the control must make sense without it. For more than a sentence, use `HoverCard`, and for
 * something to press, `Popover`.
 */
function Tooltip({
  onOpenChange,
  onOpenChangeComplete,
  whenTruncated = false,
  ...props
}: TooltipProps) {
  const delay = React.useContext(TooltipDelayContext);
  const [mounted, setMounted] = React.useState(props.defaultOpen ?? false);

  return (
    <TooltipMountedContext value={mounted || Boolean(props.open)}>
      <SDK.Tooltip
        delay={delay}
        onOpenChange={(open, details) => {
          if (open && whenTruncated && !isTruncated(details.event?.target)) details.cancel();
          onOpenChange?.(open, details);
          if (open && !details.canceled) setMounted(true);
        }}
        onOpenChangeComplete={(open) => {
          if (!open) setMounted(false);
          onOpenChangeComplete?.(open);
        }}
        {...props}
      />
    </TooltipMountedContext>
  );
}

/** Has no look of its own: pass the control to `render`. */
function TooltipTrigger(props: WithoutStyling<React.ComponentProps<typeof SDK.TooltipTrigger>>) {
  return <SDK.TooltipTrigger data-slot="tooltip-trigger" {...withoutLayoutOverrides(props)} />;
}

type TooltipContentProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.TooltipContent>, "children" | "container">
> & {
  children?: React.ReactNode;
  /**
   * Stays in the page while closed, so screen readers find it without moving focus to the trigger.
   * For text that says something its trigger doesn't.
   */
  keepMounted?: boolean;
};

/**
 * ui-sdk keeps closed content in the page. Dense screens hold hundreds of tooltips, most of them
 * repeating their trigger's own label, so this one is in the page only while it shows.
 */
function TooltipContent({ keepMounted = false, ...props }: TooltipContentProps) {
  const mounted = React.useContext(TooltipMountedContext);
  // Text that is only sometimes there would otherwise leave an empty bubble.
  if (props.children == null || props.children === "") return null;
  // A tooltip that starts open has no body to render into on the server.
  return (keepMounted || mounted) && typeof document !== "undefined" ? (
    <TooltipPopup {...props} />
  ) : null;
}

function TooltipPopup({ children, ...props }: Omit<TooltipContentProps, "keepMounted">) {
  const popoutDocument = React.useContext(PopoutDocumentContext);
  return (
    <SDK.TooltipContent
      {...withoutLayoutOverrides(props)}
      // In the body, so it takes no text styles from around the trigger and never counts as a
      // sibling there (`last:`, `space-y-*`).
      container={(popoutDocument ?? document).body}
      data-slot="tooltip-content"
      className="inline-flex w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 overflow-visible rounded-2xl bg-foreground px-3 py-1.5 text-xs text-pretty text-background transition-[opacity,scale] duration-125 ease-out-quint has-data-[slot=kbd]:pe-1.5 **:data-[slot=kbd]:rounded-lg data-starting-style:opacity-0 data-ending-style:opacity-0 motion-safe:data-starting-style:scale-97 motion-safe:data-ending-style:scale-97 data-instant:transition-none"
    >
      {children}
      <SDK.TooltipArrow className="size-2.5 rotate-45 rounded-[2px] bg-foreground data-[side=bottom]:-top-1 data-[side=left]:-right-1 data-[side=right]:-left-1 data-[side=top]:-bottom-1" />
    </SDK.TooltipContent>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
