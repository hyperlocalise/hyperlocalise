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
import { isComposing } from "@ui-sdk/core";
import * as SDK from "@ui-sdk/react/input";
import { MagnifyingGlassIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import type { FieldControlSize } from "@/components/ui/control-size";
import type { Input } from "@/components/ui/input";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
  type InputGroupStyleProps,
} from "@/components/ui/input-group";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Spinner } from "@/components/ui/spinner";
import { ViewOnlyFields } from "@/components/ui/view-only-fields";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { searchFieldMessages as messages } from "./search-field.messages";

export type SearchFieldProps = Omit<
  ComponentProps<typeof Input>,
  | "align"
  | "defaultValue"
  | "numeric"
  | "width"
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
  width?: InputGroupStyleProps["width"];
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
    <ViewOnlyFields when={false}>
      <SDK.InputGroup
        ref={rootRef}
        render={
          <InputGroup
            size={size}
            variant={variant}
            width={width}
            shape={compact ? "pill" : "rounded"}
          />
        }
      >
        <InputGroupAddon>
          {pending ? (
            <Spinner size={compact ? "sm" : "md"} />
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
          value={value}
          onChange={(event) => onValueChange(event.target.value)}
          aria-label={label}
        />
        <InputGroupAddon align="inline-end">
          {pageSearch && value === "" ? (
            <span className="inline-flex group-focus-within/input-group:hidden max-sm:hidden">
              <Shortcut keys={PAGE_SEARCH_SHORTCUT} aria-hidden />
            </span>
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
    </ViewOnlyFields>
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
        if (event.key !== "Escape" || event.defaultPrevented || isComposing(event)) {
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
