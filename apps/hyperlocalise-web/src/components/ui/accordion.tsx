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
import { type WithoutStyling, withoutLayoutOverrides } from "@/components/ui/layout/tokens";
import { cn } from "@/lib/primitives/cn";
import { CaretDownIcon, CaretUpIcon, PlusIcon, XIcon } from "@phosphor-icons/react/ssr";

type SlotProps<T extends React.ElementType> = Omit<
  WithoutStyling<React.ComponentProps<T>>,
  "children"
> & {
  children?: React.ReactNode;
};

type AccordionVariant = "card" | "page";

const AccordionContext = React.createContext<{ byKeyboard: boolean; variant: AccordionVariant }>({
  byKeyboard: false,
  variant: "card",
});

const rootVariantClassNames = {
  card: "overflow-hidden rounded-2xl border",
  page: "",
} as const satisfies Record<AccordionVariant, string>;

const itemVariantClassNames = {
  card: "not-last:border-b data-open:bg-muted/50",
  page: "border-b",
} as const satisfies Record<AccordionVariant, string>;

const triggerVariantClassNames = {
  card: "gap-6 p-4 text-sm hover:underline",
  page: "gap-8 py-7 text-base leading-snug tracking-tight sm:py-8 sm:text-xl sm:leading-snug",
} as const satisfies Record<AccordionVariant, string>;

const panelVariantClassNames = {
  card: "px-4 text-sm",
  page: "text-base",
} as const satisfies Record<AccordionVariant, string>;

const contentVariantClassNames = {
  card: "pb-4",
  page: "max-w-2xl pb-7 leading-7 text-pretty text-muted-foreground sm:pb-8",
} as const satisfies Record<AccordionVariant, string>;

const iconVariants = {
  card: { closed: CaretDownIcon, open: CaretUpIcon, className: "size-4 text-muted-foreground" },
  page: { closed: PlusIcon, open: XIcon, className: "size-5 text-foreground" },
} as const;

type AccordionProps = SlotProps<typeof SDK.Accordion> & {
  /**
   * `card` has a frame and fits between other things in the app. `page` is for the questions on a
   * marketing page: larger, with a line under each one and no frame.
   */
  variant?: AccordionVariant;
};

/**
 * Titles that each open a part of the text, for content that people read one part at a time. For one
 * part that opens and closes, use `Collapsible`. For views of one thing, use `Tabs`.
 */
function Accordion({ variant = "card", onValueChange, ...props }: AccordionProps) {
  const [byKeyboard, setByKeyboard] = React.useState(false);
  const context = React.useMemo(() => ({ byKeyboard, variant }), [byKeyboard, variant]);

  return (
    <AccordionContext.Provider value={context}>
      <SDK.Accordion
        {...withoutLayoutOverrides(props)}
        data-slot="accordion"
        className={cn("flex w-full flex-col", rootVariantClassNames[variant])}
        onValueChange={(value, details) => {
          setByKeyboard(isKeyboardPress(details.event));
          onValueChange?.(value, details);
        }}
      />
    </AccordionContext.Provider>
  );
}

function AccordionItem(props: SlotProps<typeof SDK.AccordionItem>) {
  const { variant } = React.useContext(AccordionContext);

  return (
    <SDK.AccordionItem
      {...withoutLayoutOverrides(props)}
      data-slot="accordion-item"
      className={itemVariantClassNames[variant]}
    />
  );
}

function AccordionTrigger({ children, ...props }: SlotProps<typeof SDK.AccordionTrigger>) {
  const { variant } = React.useContext(AccordionContext);
  const { closed: ClosedIcon, open: OpenIcon, className: iconClassName } = iconVariants[variant];

  return (
    <SDK.AccordionHeader className="flex">
      <SDK.AccordionTrigger
        {...withoutLayoutOverrides(props)}
        data-slot="accordion-trigger"
        className={cn(
          "group/accordion-trigger relative flex flex-1 items-start justify-between border border-transparent text-start font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset aria-disabled:pointer-events-none aria-disabled:opacity-50",
          triggerVariantClassNames[variant],
        )}
      >
        {children}
        <ClosedIcon
          aria-hidden
          data-slot="accordion-trigger-icon"
          className={cn(
            "pointer-events-none ms-auto shrink-0 group-aria-expanded/accordion-trigger:hidden",
            iconClassName,
          )}
        />
        <OpenIcon
          aria-hidden
          data-slot="accordion-trigger-icon"
          className={cn(
            "pointer-events-none ms-auto hidden shrink-0 group-aria-expanded/accordion-trigger:inline",
            iconClassName,
          )}
        />
      </SDK.AccordionTrigger>
    </SDK.AccordionHeader>
  );
}

function AccordionContent({ children, ...props }: SlotProps<typeof SDK.AccordionPanel>) {
  const { byKeyboard, variant } = React.useContext(AccordionContext);

  return (
    <SDK.AccordionPanel
      {...withoutLayoutOverrides(props)}
      data-slot="accordion-content"
      // ui-sdk measures the panel into --accordion-panel-height. A transition, not keyframes, so a
      // second click mid-open reverses from where it is.
      className={cn(
        "h-(--accordion-panel-height) overflow-hidden data-ending-style:h-0 data-starting-style:h-0",
        panelVariantClassNames[variant],
        // Actions started from the keyboard don't animate.
        !byKeyboard &&
          "transition-[height] duration-move ease-out-quint motion-reduce:transition-none",
      )}
    >
      <div
        className={cn(
          "[&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
          contentVariantClassNames[variant],
        )}
      >
        {children}
      </div>
    </SDK.AccordionPanel>
  );
}

export { Accordion, AccordionItem, AccordionTrigger, AccordionContent };
