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
import * as SDK from "@ui-sdk/react/accordion";

import { isKeyboardPress } from "@/components/ui/keyboard-press";
import { cn } from "@/lib/primitives/cn";
import { CaretDownIcon, CaretUpIcon } from "@phosphor-icons/react/ssr";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "children" | "className"
> & {
  children?: React.ReactNode;
  className?: string;
};

const KeyboardContext = React.createContext(false);

/**
 * Titles that each open a part of the text, for content that people read one part at a time. For one
 * part that opens and closes, use `Collapsible`. For views of one thing, use `Tabs`.
 */
function Accordion({ className, onValueChange, ...props }: SlotProps<typeof SDK.Accordion>) {
  const [byKeyboard, setByKeyboard] = React.useState(false);

  return (
    <KeyboardContext.Provider value={byKeyboard}>
      <SDK.Accordion
        className={cn("flex w-full flex-col overflow-hidden rounded-2xl border", className)}
        {...props}
        onValueChange={(value, details) => {
          setByKeyboard(isKeyboardPress(details.event));
          onValueChange?.(value, details);
        }}
      />
    </KeyboardContext.Provider>
  );
}

function AccordionItem({ className, ...props }: SlotProps<typeof SDK.AccordionItem>) {
  return (
    <SDK.AccordionItem
      className={cn("not-last:border-b data-open:bg-muted/50", className)}
      {...props}
    />
  );
}

function AccordionTrigger({
  className,
  children,
  ...props
}: SlotProps<typeof SDK.AccordionTrigger>) {
  return (
    <SDK.AccordionHeader className="flex">
      <SDK.AccordionTrigger
        className={cn(
          "group/accordion-trigger relative flex flex-1 items-start justify-between gap-6 border border-transparent p-4 text-start text-sm font-medium outline-none hover:underline aria-disabled:pointer-events-none aria-disabled:opacity-50 **:data-[slot=accordion-trigger-icon]:ms-auto **:data-[slot=accordion-trigger-icon]:size-4 **:data-[slot=accordion-trigger-icon]:text-muted-foreground",
          className,
        )}
        {...props}
      >
        {children}
        <CaretDownIcon
          data-slot="accordion-trigger-icon"
          className="pointer-events-none shrink-0 group-aria-expanded/accordion-trigger:hidden"
        />
        <CaretUpIcon
          data-slot="accordion-trigger-icon"
          className="pointer-events-none hidden shrink-0 group-aria-expanded/accordion-trigger:inline"
        />
      </SDK.AccordionTrigger>
    </SDK.AccordionHeader>
  );
}

function AccordionContent({ className, children, ...props }: SlotProps<typeof SDK.AccordionPanel>) {
  const byKeyboard = React.useContext(KeyboardContext);

  return (
    <SDK.AccordionPanel
      // ui-sdk measures the panel into --accordion-panel-height. A transition, not keyframes, so a
      // second click mid-open reverses from where it is.
      className={cn(
        "h-(--accordion-panel-height) overflow-hidden px-4 text-sm data-ending-style:h-0 data-starting-style:h-0",
        // Actions started from the keyboard don't animate.
        !byKeyboard &&
          "transition-[height] duration-move ease-out-quint motion-reduce:transition-none",
      )}
      {...props}
    >
      <div
        className={cn(
          "pt-0 pb-4 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
          className,
        )}
      >
        {children}
      </div>
    </SDK.AccordionPanel>
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
