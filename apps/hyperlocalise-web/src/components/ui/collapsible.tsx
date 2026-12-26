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
import * as SDK from "@ui-sdk/react/collapsible";
import { cva } from "class-variance-authority";

import { isKeyboardPress } from "@/components/ui/keyboard-press";
import {
  gapClassNames,
  type LayoutSpace,
  paddingTopClassNames,
  type WithoutStyling,
  withoutLayoutOverrides,
} from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";

const KeyboardContext = React.createContext(false);

type CollapsibleProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.Collapsible>, "children">
> & { children?: React.ReactNode };

/**
 * One part that people can open and close, such as details most of them skip. For several parts with
 * titles, use `Accordion`.
 */
function Collapsible({ onOpenChange, ...props }: CollapsibleProps) {
  const [byKeyboard, setByKeyboard] = React.useState(false);

  return (
    <KeyboardContext.Provider value={byKeyboard}>
      <SDK.Collapsible
        {...withoutLayoutOverrides(props)}
        onOpenChange={(open, details) => {
          setByKeyboard(isKeyboardPress(details.event));
          onOpenChange?.(open, details);
        }}
      />
    </KeyboardContext.Provider>
  );
}

const collapsibleTriggerVariants = cva(
  "group touch-area relative min-w-0 items-center text-start transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
  {
    variants: {
      variant: {
        // The focus ring needs room at the sides, and the text still lines up with what is around it.
        text: "-mx-1 gap-1.5 rounded-md px-1 py-0.5",
        // In the content editor the height follows the density setting.
        panel: "flex w-full gap-2 px-3.5 py-[var(--editor-item-py,0.625rem)] hover:bg-accent-muted",
      },
      size: { small: "text-sm", xsmall: "text-xs" },
      tone: { subtle: "", critical: "" },
      width: { content: "", full: "" },
    },
    compoundVariants: [
      { variant: "text", width: "content", className: "flex w-fit max-w-[calc(100%+0.5rem)]" },
      { variant: "text", width: "full", className: "flex w-[calc(100%+0.5rem)]" },
      {
        variant: "text",
        tone: "subtle",
        className: "text-muted-foreground hover:text-foreground",
      },
      {
        variant: "text",
        tone: "critical",
        className: "text-destructive hover:text-destructive/90",
      },
    ],
  },
);

type CollapsibleTriggerProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.CollapsibleTrigger>, "children">
> & {
  children?: React.ReactNode;
  /**
   * `text` is a quiet line of text with an icon. `panel` is the top row of a framed panel, from edge
   * to edge. Leave it out when `render` gives the trigger its look, such as a `Button`.
   *
   * An icon inside can turn with `group-aria-expanded:rotate-180`.
   */
  variant?: "text" | "panel";
  /** The text size of a `text` or `panel` trigger. */
  size?: "small" | "xsmall";
  /** The color of a `text` trigger. `critical` says that something inside failed. */
  tone?: "subtle" | "critical";
  /** `full` lets people press anywhere in the line of a `text` trigger. */
  width?: "content" | "full";
};

function CollapsibleTrigger({
  variant,
  size = "small",
  tone = "subtle",
  width = "content",
  ...props
}: CollapsibleTriggerProps) {
  return (
    <SDK.CollapsibleTrigger
      {...withoutLayoutOverrides(props)}
      className={
        variant ? cn(collapsibleTriggerVariants({ variant, size, tone, width })) : undefined
      }
    />
  );
}

type CollapsibleContentProps = WithoutStyling<
  Omit<React.ComponentProps<typeof SDK.CollapsiblePanel>, "children">
> & {
  children?: React.ReactNode;
  /** The space under the trigger. It opens and closes with the content. */
  paddingTop?: LayoutSpace;
  /** Stacks the children with this much space between them. */
  spacing?: LayoutSpace;
  /** Lines the content up with a `panel` trigger, inside the same frame. */
  inset?: boolean;
};

/** Glides open and closed, except from the keyboard. */
function CollapsibleContent({
  paddingTop,
  spacing,
  inset = false,
  children,
  ...props
}: CollapsibleContentProps) {
  const byKeyboard = React.useContext(KeyboardContext);

  return (
    <SDK.CollapsiblePanel
      {...withoutLayoutOverrides(props)}
      className={cn("collapsible-panel-motion", byKeyboard && "transition-none!")}
    >
      {/* Padding on the panel itself would make it jump. */}
      <div
        className={cn(
          inset && "px-3.5 pb-3.5",
          paddingTop && paddingTopClassNames[paddingTop],
          spacing && ["flex flex-col", gapClassNames[spacing]],
        )}
      >
        {children}
      </div>
    </SDK.CollapsiblePanel>
  );
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent };
