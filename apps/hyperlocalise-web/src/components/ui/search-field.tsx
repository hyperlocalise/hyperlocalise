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
import { useEffect, useRef, useState, type ComponentProps, type ReactNode } from "react";
import * as SDK from "@ui-sdk/react/input";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { FieldControlSize } from "@/components/ui/control-size";
import type { Input } from "@/components/ui/input";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Spinner } from "@/components/ui/spinner";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { searchFieldMessages as messages } from "./search-field.messages";

/** Every width but `full` applies from the `sm` breakpoint: on a phone the field takes the row. */
const WIDTHS = {
  full: "w-full",
  small: "w-full sm:w-52",
  medium: "w-full sm:w-64",
  large: "w-full sm:w-80",
} as const;

export type SearchFieldProps = Omit<
  ComponentProps<typeof Input>,
  | "className"
  | "defaultValue"
  | "numeric"
  | "onChange"
  | "size"
  | "style"
  | "type"
  | "value"
  | "variant"
  | "aria-label"
> & {
  value: string;
  onValueChange: (value: string) => void;
  /** Names the field. Leave it out only inside a `Field` with a `FieldLabel`. */
  label?: string;
  /** `compact` is the round field of list toolbars. */
  size?: Exclude<FieldControlSize, "lg">;
  width?: keyof typeof WIDTHS;
  /** `plain` has no border, for the top of a popup or panel that has its own. */
  variant?: "outline" | "plain";
  /** Shows that results for the current text are on their way. */
  pending?: boolean;
  /**
   * The search box of the page itself, not of a dialog or a popup. `/` moves focus here, and the
   * field shows that key while it is empty and not in use.
   */
  pageSearch?: boolean;
  /** Something after the text, such as a Search button. */
  action?: ReactNode;
};

const PAGE_SEARCH_SHORTCUT = "/";

function usePageSearchShortcut(enabled: boolean, focus: () => void) {
  const intl = useIntl();
  useShortcutGroup(
    enabled
      ? {
          id: "page",
          label: intl.formatMessage(shortcutsMessages.thisPage),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            {
              id: "search",
              label: intl.formatMessage(messages.focusSearch),
              keys: PAGE_SEARCH_SHORTCUT,
              run: focus,
            },
          ],
        }
      : null,
  );
}

/**
 * A search box: an icon, the text, and a button that empties it. Escape empties it too, so a dialog
 * around it closes on the next press.
 */
export function SearchField({
  value,
  onValueChange,
  label,
  size = "default",
  width = "full",
  variant = "outline",
  pending = false,
  pageSearch = false,
  action,
  ...props
}: SearchFieldProps) {
  const intl = useIntl();
  const rootRef = useRef<HTMLDivElement>(null);
  usePageSearchShortcut(pageSearch, () => {
    const input = rootRef.current?.querySelector("input");
    input?.focus();
    input?.select();
  });
  const compact = size === "compact";
  return (
    <SDK.InputGroup
      ref={rootRef}
      render={
        <InputGroup
          size={size}
          className={cn(
            WIDTHS[width],
            compact && "rounded-full",
            variant === "plain" &&
              "rounded-none border-0 bg-transparent has-[[data-slot=input-group-control]:focus-visible]:ring-0",
          )}
        />
      }
    >
      <InputGroupAddon className={cn(compact && "ps-2.5")}>
        {pending ? (
          <Spinner className={cn(compact && "size-3.5")} />
        ) : (
          <MagnifyingGlassIcon className={cn(compact && "size-3.5")} aria-hidden />
        )}
      </InputGroupAddon>
      <InputGroupInput
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        autoCapitalize="none"
        autoCorrect="off"
        spellCheck={false}
        {...props}
        size={size}
        value={value}
        onChange={(event) => onValueChange(event.target.value)}
        aria-label={label}
        className="[&::-webkit-search-cancel-button]:appearance-none"
      />
      <InputGroupAddon align="inline-end" className={cn(compact ? "pe-1.5" : "pe-2")}>
        {pageSearch && value === "" ? (
          <Shortcut
            keys={PAGE_SEARCH_SHORTCUT}
            aria-hidden
            className="group-focus-within/input-group:hidden max-sm:hidden"
          />
        ) : null}
        <SDK.InputClear
          aria-label={intl.formatMessage(messages.clear)}
          render={<Button type="button" variant="ghost" size="icon-xs" />}
        >
          <XIcon />
        </SDK.InputClear>
        {action}
      </InputGroupAddon>
    </SDK.InputGroup>
  );
}

/**
 * A round search button for list toolbars that turns into a `SearchField`. It turns back when the
 * field is left empty, or on Escape.
 */
export function ExpandingSearchField({
  label,
  triggerVariant = "pill",
  onFocus,
  onBlur,
  onKeyDown,
  ...props
}: Omit<SearchFieldProps, "size" | "variant" | "autoFocus" | "ref"> & {
  label: string;
  /** Match the buttons beside it. */
  triggerVariant?: "pill" | "quiet";
}) {
  const { value, onValueChange, pageSearch = false } = props;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const returnFocusRef = useRef(false);
  const expanded = open || value !== "";
  // Once open, the field inside takes the shortcut over.
  usePageSearchShortcut(pageSearch && !expanded, () => setOpen(true));

  useEffect(() => {
    if (expanded || !returnFocusRef.current) return;
    returnFocusRef.current = false;
    triggerRef.current?.focus();
  }, [expanded]);

  if (!expanded) {
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              ref={triggerRef}
              type="button"
              variant={triggerVariant}
              size="icon-compact"
              shape="pill"
              aria-label={label}
              onClick={() => setOpen(true)}
            />
          }
        >
          <MagnifyingGlassIcon aria-hidden />
        </TooltipTrigger>
        <TooltipContent side="bottom">
          {label}
          {pageSearch ? <Shortcut keys={PAGE_SEARCH_SHORTCUT} /> : null}
        </TooltipContent>
      </Tooltip>
    );
  }
  return (
    <SearchField
      width="medium"
      {...props}
      label={label}
      size="compact"
      // Only when someone opened it: text that is already there on load must not take focus.
      autoFocus={open && value === ""}
      onFocus={(event) => {
        // Keeps the field in place when its text is cleared.
        setOpen(true);
        onFocus?.(event);
      }}
      onBlur={(event) => {
        if (value === "") setOpen(false);
        onBlur?.(event);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.key !== "Escape" || event.defaultPrevented || event.nativeEvent.isComposing) {
          return;
        }
        event.preventDefault();
        returnFocusRef.current = true;
        onValueChange("");
        setOpen(false);
      }}
    />
  );
}
