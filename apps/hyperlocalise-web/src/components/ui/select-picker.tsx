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
import { CaretDownIcon, CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";

import { usePopoutPortalContainer } from "@/components/ui/popout-document";
import { cn } from "@/lib/primitives/cn";

const SelectPicker = SDK.Select;
const SelectPickerGroup = SDK.SelectGroup;
const SelectPickerValue = SDK.SelectValue;

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "className" | "children"
> & {
  className?: string;
  children?: React.ReactNode;
};

function SelectPickerTrigger({
  children,
  leading,
  trailing,
  className,
  ...props
}: SlotProps<typeof SDK.SelectTrigger> & {
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <SDK.SelectTrigger
      data-slot="select-trigger"
      className={cn(
        "flex h-9 min-w-0 items-center gap-2.5 rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 data-open:border-ring",
        className,
      )}
      {...props}
    >
      {leading}
      <span className="min-w-0 flex-1 truncate text-start">
        {children ?? <SelectPickerValue />}
      </span>
      {trailing && (
        <span
          data-slot="select-detail"
          className="truncate text-[13px] font-normal text-muted-foreground"
        >
          {trailing}
        </span>
      )}
      <CaretDownIcon aria-hidden className="size-4 shrink-0" />
    </SDK.SelectTrigger>
  );
}

function SelectPickerContent({
  children,
  className,
  searchPlaceholder,
  empty,
  footer,
  ...props
}: SlotProps<typeof SDK.SelectContent> & {
  searchPlaceholder?: string;
  empty?: React.ReactNode;
  footer?: React.ReactNode;
}) {
  const container = usePopoutPortalContainer();
  return (
    <SDK.SelectContent
      container={container}
      align="end"
      sideOffset={8}
      data-slot="select-content"
      className={cn(
        "z-popover flex max-h-(--available-height) w-88 max-w-(--available-width) flex-col overflow-hidden rounded-2xl bg-popover p-1.5 text-sm text-popover-foreground shadow-floating ring-1 ring-border outline-none",
        className,
      )}
      {...props}
    >
      {searchPlaceholder && (
        <div className="flex h-10 shrink-0 items-center gap-2.5 border-b border-border px-2.5 text-muted-foreground">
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
        <SDK.SelectEmpty className="py-6 text-center text-muted-foreground">
          {empty}
        </SDK.SelectEmpty>
      )}
      <SDK.SelectList className="min-h-0 max-h-90 overflow-y-auto overscroll-contain outline-none">
        {children}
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
          className="mt-1 shrink-0 border-t border-border pt-1 text-primary"
        >
          {footer}
        </div>
      )}
    </SDK.SelectContent>
  );
}

function SelectPickerLabel({ className, ...props }: SlotProps<typeof SDK.SelectGroupLabel>) {
  return (
    <SDK.SelectGroupLabel
      className={cn("px-2.5 pt-3 pb-1 text-[13px] font-medium text-muted-foreground", className)}
      {...props}
    />
  );
}

function SelectPickerItem({
  value,
  children,
  leading,
  trailing,
  className,
  ...props
}: SlotProps<typeof SDK.SelectItem<string>> & {
  leading?: React.ReactNode;
  trailing?: React.ReactNode;
}) {
  return (
    <SDK.SelectItem
      value={value}
      data-slot="select-item"
      className={cn(
        "flex min-h-9 cursor-default items-center gap-2 rounded-lg px-2.5 py-2 outline-none select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-selected:bg-primary-muted data-selected:font-medium data-selected:text-primary",
        className,
      )}
      {...props}
    >
      {leading && <SDK.SelectItemIcon>{leading}</SDK.SelectItemIcon>}
      <SDK.SelectItemText className="min-w-0 flex-1 truncate [&_mark]:bg-transparent [&_mark]:font-semibold [&_mark]:text-inherit">
        {children}
      </SDK.SelectItemText>
      {trailing && (
        <span data-slot="select-detail" className="truncate text-xs font-normal">
          {trailing}
        </span>
      )}
      <SDK.SelectItemIndicator>
        <CheckIcon aria-hidden className="size-4" />
      </SDK.SelectItemIndicator>
    </SDK.SelectItem>
  );
}

export {
  SelectPicker,
  SelectPickerTrigger,
  SelectPickerValue,
  SelectPickerContent,
  SelectPickerGroup,
  SelectPickerLabel,
  SelectPickerItem,
};
