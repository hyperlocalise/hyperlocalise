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
import {
  CaretDownIcon,
  CaretUpDownIcon,
  CaretUpIcon,
  CheckIcon,
  MagnifyingGlassIcon,
} from "@phosphor-icons/react";

import { CONTROL_SIZES, type FieldControlSize } from "@/components/ui/control-size";
import { useTopLayerContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "className" | "children"
> & {
  className?: string;
  children?: React.ReactNode;
};

const TRIGGER_WIDTHS = {
  fit: "w-fit",
  full: "w-full min-w-0",
  fill: "min-w-0 flex-1",
} as const;

const CONTENT_WIDTHS = {
  trigger: "w-(--anchor-width) min-w-36",
  content: "w-max min-w-68 max-w-[min(22rem,calc(100vw-2rem))]",
  wide: "w-88 max-w-(--available-width)",
} as const;

/** Without an option for it, an empty string means nothing is chosen, so the placeholder shows. */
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
  return <SDK.SelectGroup {...props} />;
}

function SelectValue({ className, ...props }: React.ComponentProps<typeof SDK.SelectValue>) {
  return <SDK.SelectValue className={cn("flex flex-1 text-start", className)} {...props} />;
}

function SelectTrigger({
  className,
  size = "default",
  width = "fit",
  showIcon = true,
  leading,
  trailing,
  children,
  ...props
}: SlotProps<typeof SDK.SelectTrigger> & {
  size?: FieldControlSize;
  /** `full` takes the whole line; `fill` takes the space left in a row. */
  width?: keyof typeof TRIGGER_WIDTHS;
  showIcon?: boolean;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  const sizing = CONTROL_SIZES[size];
  return (
    <SDK.SelectTrigger
      data-size={size}
      className={cn(
        "flex items-center justify-between rounded-lg border border-input bg-input/30 py-2 text-sm whitespace-nowrap transition-colors outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-[3px] aria-invalid:ring-destructive/20 data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5 dark:hover:bg-input/50 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0",
        TRIGGER_WIDTHS[width],
        sizing.height,
        sizing.padding,
        sizing.icon,
        size === "sm" ? CONTROL_SIZES.default.gap : sizing.gap,
        size === "compact" && "py-1 text-xs *:data-[slot=select-value]:gap-1",
        className,
      )}
      {...props}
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
  className,
  children,
  width = "trigger",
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
  /** `trigger` matches the trigger, `content` fits the options, `wide` suits a searchable list. */
  width?: keyof typeof CONTENT_WIDTHS;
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
        className,
      )}
      {...props}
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
      <SDK.SelectList
        className={cn(
          "min-h-0 overflow-x-hidden overflow-y-auto overscroll-contain p-1 outline-none",
          searchable && "max-h-90",
        )}
      >
        {!searchable && (
          <SDK.SelectScrollUpArrow className="sticky -top-1 z-10 -m-1 flex items-center justify-center bg-popover py-1">
            <CaretUpIcon className="size-4" />
          </SDK.SelectScrollUpArrow>
        )}
        {children}
        {!searchable && (
          <SDK.SelectScrollDownArrow className="sticky -bottom-1 z-10 -m-1 flex items-center justify-center bg-popover py-1">
            <CaretDownIcon className="size-4" />
          </SDK.SelectScrollDownArrow>
        )}
      </SDK.SelectList>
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

function SelectLabel({ className, ...props }: SlotProps<typeof SDK.SelectGroupLabel>) {
  return (
    <SDK.SelectGroupLabel
      className={cn("px-3 py-2.5 text-xs text-muted-foreground", className)}
      {...props}
    />
  );
}

function SelectDetail({ children, className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="select-detail"
      className={cn("ms-auto truncate text-xs text-muted-foreground", className)}
      {...props}
    >
      {children}
    </span>
  );
}

function SelectItem<T = string>({
  className,
  children,
  label,
  leading,
  trailing,
  ...props
}: Omit<React.ComponentProps<typeof SDK.SelectItem<T>>, "className" | "children"> & {
  className?: string;
  children?: React.ReactNode;
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <SDK.SelectItem<T>
      // Without a label, the trigger would show the trailing text as part of the option.
      label={label ?? (typeof children === "string" ? children : undefined)}
      className={cn(
        "relative flex w-full cursor-default items-center gap-2.5 rounded-xl py-2 pe-8 ps-3 text-sm outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className,
      )}
      {...props}
    >
      <span
        className={cn(
          "flex flex-1 gap-2 whitespace-nowrap",
          typeof children === "string" ? "min-w-0" : "shrink-0",
        )}
      >
        {leading}
        {typeof children === "string" ? (
          <SDK.SelectItemText className="truncate [&_mark]:bg-transparent [&_mark]:font-semibold [&_mark]:text-inherit">
            {children}
          </SDK.SelectItemText>
        ) : (
          children
        )}
      </span>
      {trailing && <SelectDetail>{trailing}</SelectDetail>}
      <SDK.SelectItemIndicator className="pointer-events-none absolute end-2 flex size-4 items-center justify-center">
        <CheckIcon aria-hidden />
      </SDK.SelectItemIndicator>
    </SDK.SelectItem>
  );
}

function SelectSeparator({ className, ...props }: SlotProps<typeof SDK.SelectSeparator>) {
  return (
    <SDK.SelectSeparator
      className={cn("pointer-events-none -mx-1 my-1 h-px bg-border/50", className)}
      {...props}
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
