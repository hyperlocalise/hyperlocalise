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
import * as SDK from "@ui-sdk/react/combobox";
import { CaretDownIcon, CheckIcon, XIcon } from "@phosphor-icons/react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
  type InputGroupStyleProps,
} from "@/components/ui/input-group";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";

type ComboboxProps<T, Multiple extends boolean | undefined> = Omit<
  SDK.ComboboxSharedOptions<T>,
  "items" | "emptyItems" | "itemToValue" | "itemToLabel"
> & {
  items: readonly T[];
  /** The string that identifies an item, and what a form submits. */
  itemToValue: (item: T) => string;
  itemToLabel: (item: T) => string;
  /** More text that finds an item, such as a locale's code. */
  itemToKeywords?: (item: T) => string[];
  multiple?: Multiple;
  value?: SDK.ComboboxValueData<T, Multiple>;
  defaultValue?: SDK.ComboboxValueData<T, Multiple>;
  onValueChange?: (
    value: SDK.ComboboxValueData<T, Multiple>,
    details: { reason: SDK.ComboboxValueChangeReason; cancel: () => void },
  ) => void;
  children?: React.ReactNode;
};

/** The field the list lines up with. The input alone is narrower than the box around it. */
const ComboboxAnchorContext = React.createContext<{
  anchor: HTMLElement | null;
  setAnchor: (element: HTMLElement | null) => void;
}>({ anchor: null, setAnchor: () => {} });

/**
 * Picks one or several values from a list by typing. If the list is short enough to scan, use
 * `Select`.
 */
function Combobox<T, Multiple extends boolean | undefined = false>({
  items,
  itemToKeywords,
  children,
  ...props
}: ComboboxProps<T, Multiple>) {
  const [anchor, setAnchor] = React.useState<HTMLElement | null>(null);
  const anchorContext = React.useMemo(() => ({ anchor, setAnchor }), [anchor]);
  const { itemToLabel } = props;
  const listItems = items.map((item) => ({
    value: item,
    label: itemToLabel(item),
    keywords: itemToKeywords?.(item),
  }));
  const options = { ...props, items: listItems } as unknown as SDK.ComboboxProps<T, Multiple>;
  return (
    <ComboboxAnchorContext value={anchorContext}>
      <SDK.Combobox<T, Multiple> {...options}>{children}</SDK.Combobox>
    </ComboboxAnchorContext>
  );
}

const ComboboxValue = SDK.ComboboxValue;

function ComboboxInput({
  variant,
  width,
  children,
  disabled = false,
  showTrigger = true,
  showClear = false,
  clearLabel,
  triggerLabel,
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.ComboboxInput>> &
  Pick<InputGroupStyleProps, "variant" | "width"> & {
    children?: React.ReactNode;
    showTrigger?: boolean;
    showClear?: boolean;
    /** Accessible name of the clear button. */
    clearLabel?: string;
    /** Accessible name of the button that opens the list. Defaults to the input's `aria-label`. */
    triggerLabel?: string;
  }) {
  const { setAnchor } = React.use(ComboboxAnchorContext);
  return (
    <InputGroup ref={setAnchor} variant={variant} width={width}>
      <SDK.ComboboxInput
        render={<InputGroupInput disabled={disabled} />}
        {...withoutLayoutOverrides(props)}
      />
      <InputGroupAddon align="inline-end">
        {showTrigger ? (
          <span className="flex group-has-data-[slot=combobox-clear]/input-group:hidden">
            <SDK.ComboboxTrigger
              aria-label={triggerLabel ?? props["aria-label"]}
              render={<Button type="button" size="icon-xs" variant="ghost" disabled={disabled} />}
            >
              <CaretDownIcon className="pointer-events-none size-4 text-muted-foreground" />
            </SDK.ComboboxTrigger>
          </span>
        ) : null}
        {showClear ? (
          <SDK.ComboboxClear
            aria-label={clearLabel}
            render={<InputGroupButton size="icon-xs" variant="ghost" disabled={disabled} />}
          >
            <XIcon className="pointer-events-none" />
          </SDK.ComboboxClear>
        ) : null}
      </InputGroupAddon>
      {children}
    </InputGroup>
  );
}

function ComboboxContent({
  side = "bottom",
  sideOffset = 6,
  align = "start",
  alignOffset = 0,
  anchor,
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.ComboboxContent>>) {
  const container = useTopLayerContainer();
  const field = React.use(ComboboxAnchorContext);
  return (
    <SDK.ComboboxContent
      {...withoutLayoutOverrides(props)}
      container={container}
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      anchor={anchor ?? field.anchor ?? undefined}
      // The popup renders next to its input, so it resets the text styles it would inherit.
      className="pointer-events-auto isolate flex max-h-(--available-height) w-(--anchor-width) max-w-(--available-width) min-w-36 cursor-default flex-col overflow-hidden rounded-2xl border-0 bg-popover/70 p-0 text-start font-sans text-sm font-normal tracking-normal whitespace-normal text-popover-foreground normal-case shadow-floating ring-1 ring-border outline-none before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:backdrop-blur-2xl before:backdrop-saturate-150"
    />
  );
}

function ComboboxList<T>({
  children,
  ...props
}: Omit<WithoutStyling<React.ComponentProps<typeof SDK.ComboboxList>>, "children"> & {
  /** Renders one matching item. */
  children: (item: T) => React.ReactNode;
}) {
  return (
    <ScrollArea
      overscroll="contain"
      maxHeight="medium"
      list={
        <SDK.ComboboxList {...withoutLayoutOverrides(props)} className="p-1 empty:p-0">
          {(state) => (state.items as SDK.ListItem<T>[]).map((item) => children(item.value))}
        </SDK.ComboboxList>
      }
    />
  );
}

function ComboboxItem<T>({
  children,
  ...props
}: Omit<WithoutStyling<React.ComponentProps<typeof SDK.ComboboxItem<T>>>, "children"> & {
  children?: React.ReactNode;
}) {
  return (
    <SDK.ComboboxItem<T>
      {...withoutLayoutOverrides(props)}
      className="relative flex w-full cursor-default items-center gap-2.5 rounded-xl py-2 pe-8 ps-3 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
    >
      {children}
      <SDK.ComboboxItemIndicator className="pointer-events-none absolute end-2 flex size-4 items-center justify-center">
        <CheckIcon aria-hidden />
      </SDK.ComboboxItemIndicator>
    </SDK.ComboboxItem>
  );
}

function ComboboxEmpty(props: WithoutStyling<React.ComponentProps<typeof SDK.ComboboxEmpty>>) {
  return (
    <SDK.ComboboxEmpty
      {...withoutLayoutOverrides(props)}
      className="w-full py-2 text-center text-sm text-muted-foreground empty:hidden"
    />
  );
}

function ComboboxChips({
  maxHeight,
  ...props
}: WithoutStyling<React.ComponentProps<typeof SDK.ComboboxChips>> & {
  /** `small` shows about four lines of chips, then scrolls. For a list that can grow long. */
  maxHeight?: "small";
}) {
  return (
    <SDK.ComboboxChips
      {...withoutLayoutOverrides(props)}
      className={cn(
        "flex min-h-9 w-full flex-wrap items-center gap-1.5 rounded-lg border border-input bg-input/30 bg-clip-padding px-2.5 py-1.5 text-sm transition-colors focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 has-aria-invalid:border-destructive has-aria-invalid:ring-[3px] has-aria-invalid:ring-destructive/20 has-data-[slot=combobox-chip]:px-1.5 dark:has-aria-invalid:border-destructive/50 dark:has-aria-invalid:ring-destructive/40",
        maxHeight === "small" && "max-h-28 overflow-y-auto",
      )}
    />
  );
}

function ComboboxChip<T>({
  children,
  showRemove = true,
  removeLabel,
  ...props
}: Omit<WithoutStyling<React.ComponentProps<typeof SDK.ComboboxChip<T>>>, "children"> & {
  children?: React.ReactNode;
  showRemove?: boolean;
  removeLabel?: string;
}) {
  return (
    <SDK.ComboboxChip<T>
      {...withoutLayoutOverrides(props)}
      className="flex h-[calc(--spacing(5.5))] w-fit items-center justify-center gap-1 rounded-lg bg-muted-foreground/10 px-2 text-xs font-medium whitespace-nowrap text-foreground data-disabled:pointer-events-none data-disabled:opacity-50 has-data-[slot=combobox-chip-remove]:pe-0"
    >
      {children}
      {showRemove ? (
        <SDK.ComboboxChipRemove
          className={cn(
            buttonVariants({ variant: "ghost", size: "icon-xs" }),
            "-ms-1 opacity-50 hover:opacity-100",
          )}
          aria-label={removeLabel}
        >
          <XIcon className="pointer-events-none" />
        </SDK.ComboboxChipRemove>
      ) : null}
    </SDK.ComboboxChip>
  );
}

function ComboboxChipsInput(props: WithoutStyling<React.ComponentProps<typeof SDK.ComboboxInput>>) {
  return (
    <SDK.ComboboxInput
      {...withoutLayoutOverrides(props)}
      className="min-w-16 flex-1 bg-transparent outline-none"
    />
  );
}

export {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
};
