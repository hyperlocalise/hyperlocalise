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
import * as SDK from "@ui-sdk/react/select";
import { CaretUpDownIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";

import { ScrollArea } from "@/components/ui/scroll-area";
import { CONTROL_ICONS, CONTROL_SIZES, type FieldControlSize } from "@/components/ui/control-size";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { cn } from "@/lib/primitives/cn";

import { type WithoutStyling, withoutLayoutOverrides } from "./layout/tokens";

type SlotProps<T extends React.ElementType> = Omit<
  WithoutStyling<React.ComponentProps<T>>,
  "children"
> & {
  children?: React.ReactNode;
};

const TRIGGER_WIDTHS = {
  fit: "w-fit max-w-full",
  full: "w-full min-w-0",
  fill: "min-w-0 flex-1",
  "2xs": "w-32 shrink-0",
  xs: "w-40 shrink-0",
  /** Leaves room for another control beside it on a phone. */
  xsToMd: "w-40 shrink-0 sm:w-56",
  sm: "w-full min-w-0 sm:w-48 sm:shrink-0",
  md: "w-full min-w-0 sm:w-64 sm:shrink-0",
  lg: "w-full min-w-0 sm:w-72 sm:shrink-0",
  xl: "w-full min-w-0 sm:w-80 sm:shrink-0",
} as const;

const TRIGGER_VARIANTS = {
  outline: "justify-between border-input bg-input/30 dark:hover:bg-input/50",
  ghost:
    "justify-start border-transparent bg-transparent px-2 hover:bg-accent focus-visible:bg-accent aria-expanded:bg-accent",
  pill: "justify-start gap-2 rounded-full border-transparent bg-transparent px-2 hover:bg-accent focus-visible:bg-accent aria-expanded:bg-accent",
} as const;

const CONTENT_WIDTHS = {
  trigger: "w-(--anchor-width) min-w-36",
  content: "w-max min-w-68 max-w-[min(22rem,calc(100vw-2rem))]",
  contentLarge: "w-max min-w-68 max-w-[min(28rem,calc(100vw-2rem))]",
  wide: "w-88 max-w-(--available-width)",
} as const;

/**
 * Picks one value from a longer list. For two to five short options use `SegmentedControl`, and for
 * a list people type to search and pick several from, use `Combobox`.
 *
 * Without an option for it, an empty string means nothing is chosen, so the placeholder shows.
 */
function Select<T = string, Multiple extends boolean | undefined = false>(
  props: SDK.SelectProps<T, Multiple>,
) {
  const hasEmptyOption = props.items?.some(
    (item) => typeof item === "object" && "value" in item && item.value === "",
  );
  if (props.value !== "" || hasEmptyOption) return <SDK.Select<T, Multiple> {...props} />;
  return <SDK.Select<T, Multiple> {...props} value={null as typeof props.value} />;
}

function SelectGroup(props: SlotProps<typeof SDK.SelectGroup>) {
  return <SDK.SelectGroup {...withoutLayoutOverrides(props)} />;
}

function SelectValue(props: WithoutStyling<React.ComponentProps<typeof SDK.SelectValue>>) {
  return (
    <SDK.SelectValue
      {...withoutLayoutOverrides(props)}
      className="flex min-w-0 flex-1 text-start"
    />
  );
}

function SelectTrigger({
  size = "default",
  width = "fit",
  variant = "outline",
  tone = "default",
  textSize = size === "compact" ? "xsmall" : "small",
  font = "sans",
  active = false,
  showIcon = true,
  leading,
  trailing,
  children,
  ...props
}: SlotProps<typeof SDK.SelectTrigger> & {
  size?: FieldControlSize;
  /**
   * `full` takes the whole line; `fill` takes the space left in a row. From `sm` up, a fixed width
   * fills the line on phones.
   */
  width?: keyof typeof TRIGGER_WIDTHS;
  /**
   * `ghost` reads as text until it is hovered, for a value that is edited in place. `pill` is one
   * that stands between `PropertyPill`s.
   */
  variant?: keyof typeof TRIGGER_VARIANTS;
  tone?: "default" | "subtle";
  textSize?: "small" | "xsmall";
  /** `mono` suits an identifier, such as a locale code. */
  font?: "sans" | "mono";
  /** Tints the trigger, for a filter that is on. */
  active?: boolean;
  showIcon?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const viewOnly = useViewOnly();
  if (viewOnly) {
    return (
      <ViewOnlyValue id={props.id} label={props["aria-label"]} icon={leading} font={font}>
        {children}
      </ViewOnlyValue>
    );
  }
  const sizing = CONTROL_SIZES[size];
  return (
    <SDK.SelectTrigger
      {...withoutLayoutOverrides(props)}
      data-size={size}
      className={cn(
        "relative touch-area flex items-center rounded-lg border py-2 whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        TRIGGER_WIDTHS[width],
        sizing.height,
        sizing.padding,
        textSize === "xsmall" ? CONTROL_ICONS.compact : CONTROL_ICONS.default,
        size === "sm" ? CONTROL_SIZES.default.gap : sizing.gap,
        size === "compact" && "py-1 *:data-[slot=select-value]:gap-1",
        TRIGGER_VARIANTS[variant],
        variant === "ghost" && "gap-2",
        textSize === "xsmall" ? "text-xs" : "text-sm",
        tone === "subtle" && "text-muted-foreground hover:text-foreground",
        font === "mono" && "font-mono",
        active && "border-primary-border bg-primary-muted dark:hover:bg-primary-muted",
      )}
    >
      {leading}
      {typeof children === "string" ? (
        <span className="min-w-0 flex-1 truncate text-start">{children}</span>
      ) : (
        children
      )}
      {trailing && <SelectDetail>{trailing}</SelectDetail>}
      {showIcon ? <CaretUpDownIcon aria-hidden className="text-muted-foreground" /> : null}
    </SDK.SelectTrigger>
  );
}

function SelectContent({
  children,
  width = "trigger",
  maxHeight,
  searchPlaceholder,
  empty,
  footer,
  side = "bottom",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  alignItemWithTrigger,
  ...props
}: SlotProps<typeof SDK.SelectContent> & {
  /**
   * `trigger` matches the trigger, `content` fits the options, `contentLarge` leaves them more room,
   * and `wide` suits a searchable list.
   */
  width?: keyof typeof CONTENT_WIDTHS;
  /** Shortens a long list that would otherwise fill the height of the screen. */
  maxHeight?: "medium" | "large";
  /** Adds a search field above the options. Pass `empty` with it. */
  searchPlaceholder?: string;
  empty?: React.ReactNode;
  /** Actions below the options, such as a button that adds one. */
  footer?: React.ReactNode;
}) {
  const container = useTopLayerContainer();
  const searchable = Boolean(searchPlaceholder);
  return (
    <SDK.SelectContent
      {...withoutLayoutOverrides(props)}
      container={container}
      side={side}
      sideOffset={sideOffset}
      align={align}
      alignOffset={alignOffset}
      alignItemWithTrigger={alignItemWithTrigger ?? !searchable}
      className={cn(
        // In a modal the popup renders next to its trigger, so it resets the text styles it would inherit.
        "pointer-events-auto isolate flex max-h-(--available-height) cursor-default flex-col overflow-hidden rounded-2xl border-0 bg-popover/70 p-0 text-start font-sans text-sm font-normal tracking-normal whitespace-normal text-popover-foreground normal-case shadow-floating ring-1 ring-border outline-none before:pointer-events-none before:absolute before:inset-0 before:-z-1 before:rounded-[inherit] before:backdrop-blur-2xl before:backdrop-saturate-150",
        CONTENT_WIDTHS[width],
      )}
    >
      {searchable && (
        <div className="flex h-10 shrink-0 items-center gap-2.5 border-b border-border px-3 text-muted-foreground">
          <MagnifyingGlassIcon aria-hidden className="size-4 shrink-0" />
          <SDK.SelectInput
            // Let the browser tab to a footer action before the SDK dismisses the list.
            onKeyDownCapture={(event) => {
              if (footer && event.key === "Tab" && !event.shiftKey) event.stopPropagation();
            }}
            aria-label={searchPlaceholder}
            placeholder={searchPlaceholder}
            className="min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-muted-foreground md:text-sm"
          />
        </div>
      )}
      {empty && (
        <SDK.SelectEmpty className="py-6 text-center text-muted-foreground empty:hidden">
          {empty}
        </SDK.SelectEmpty>
      )}
      {/* The list scrolls, not the popup, so the popup's blur layer stays behind the items. */}
      <ScrollArea
        overscroll="contain"
        maxHeight={maxHeight ?? (searchable ? "large" : "none")}
        list={<SDK.SelectList className="p-1">{children}</SDK.SelectList>}
      />
      {footer && (
        <div
          data-slot="select-footer"
          onKeyDownCapture={(event) => {
            // Footer buttons own activation. Escape and forward Tab still dismiss the popup.
            if (
              event.key === "Enter" ||
              event.key === " " ||
              (event.key === "Tab" && event.shiftKey)
            )
              event.stopPropagation();
          }}
          className="shrink-0 border-t border-border p-1 text-primary"
        >
          {footer}
        </div>
      )}
    </SDK.SelectContent>
  );
}

function SelectLabel(props: SlotProps<typeof SDK.SelectGroupLabel>) {
  return (
    <SDK.SelectGroupLabel
      {...withoutLayoutOverrides(props)}
      className="px-3 py-2.5 text-xs text-muted-foreground"
    />
  );
}

function SelectDetail({ children, ...props }: WithoutStyling<React.ComponentProps<"span">>) {
  return (
    <span
      data-slot="select-detail"
      {...withoutLayoutOverrides(props)}
      className="ms-auto truncate text-xs text-muted-foreground"
    >
      {children}
    </span>
  );
}

function SelectItem<T = string>({
  children,
  label,
  description,
  leading,
  trailing,
  ...props
}: Omit<WithoutStyling<React.ComponentProps<typeof SDK.SelectItem<T>>>, "children"> & {
  children?: React.ReactNode;
  /** A line below the option that explains it. It wraps, so give the list `width="content"`. */
  description?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const text =
    typeof children === "string" ? (
      <SDK.SelectItemText className="truncate [&_mark]:bg-transparent [&_mark]:font-semibold [&_mark]:text-inherit">
        {children}
      </SDK.SelectItemText>
    ) : (
      children
    );
  return (
    <SDK.SelectItem<T>
      {...withoutLayoutOverrides(props)}
      // Without a label, the trigger would show the trailing text as part of the option.
      label={label ?? (typeof children === "string" ? children : undefined)}
      className="relative flex w-full cursor-default items-center gap-2.5 rounded-xl py-2 pe-8 ps-3 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
    >
      <span
        className={cn(
          "flex flex-1 gap-2 whitespace-nowrap",
          typeof children === "string" || description ? "min-w-0" : "shrink-0",
        )}
      >
        {leading}
        {description ? (
          <span className="flex min-w-0 flex-col gap-0.5">
            {text}
            <span className="text-xs leading-relaxed text-pretty wrap-break-word whitespace-normal text-muted-foreground">
              {description}
            </span>
          </span>
        ) : (
          text
        )}
      </span>
      {trailing && <SelectDetail>{trailing}</SelectDetail>}
      <SDK.SelectItemIndicator className="pointer-events-none absolute end-2 flex size-4 items-center justify-center">
        <CheckIcon aria-hidden />
      </SDK.SelectItemIndicator>
    </SDK.SelectItem>
  );
}

function SelectSeparator(props: SlotProps<typeof SDK.SelectSeparator>) {
  return (
    <SDK.SelectSeparator
      {...withoutLayoutOverrides(props)}
      className="pointer-events-none -mx-1 my-1 h-px bg-border-faint"
    />
  );
}

export {
  Select,
  SelectContent,
  SelectDetail,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
};
