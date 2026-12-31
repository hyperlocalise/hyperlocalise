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
import { XIcon } from "@phosphor-icons/react";
import { createContext, useContext, useRef, type ComponentProps, type ReactNode } from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { Button, ButtonChevron } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Box } from "@/components/ui/layout/box";
import { OperationProgress, type OperationProgressProps } from "@/components/ui/operation-progress";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { SelectionResultNotice, type SelectionResultState } from "@/components/ui/selection-result";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { selectionBarMessages as messages } from "./selection-bar.messages";

/**
 * For what lies straight on the slate of the bar. The buttons and a failure have a background of
 * their own, so they keep the colors of the page.
 */
const ON_BAR = "dark on-tooltip";

const SelectionBarBusyContext = createContext(false);

const selectAllMessages = {
  list: messages.selectAll,
  page: messages.selectAllOnPage,
  loaded: messages.selectAllLoaded,
} as const;

export type SelectionBarProps = {
  /** How many rows are selected. The bar shows from the first one. */
  count: number;
  /** How many rows `onSelectAll` selects. The offer goes away once they all are. */
  total: number;
  /** What `total` counts, when that is not the whole list. */
  scope?: keyof typeof selectAllMessages;
  /** For a selection that also holds rows from other pages: whether the rows here are all in it. */
  allSelected?: boolean;
  onSelectAll: () => void;
  /** Also runs on Escape. */
  onClear: () => void;
  /** The running action. It locks the bar, and keeps it in place when the selection empties. */
  progress?: Omit<OperationProgressProps, "layout"> | null;
  /** Locks the bar while something else, such as a dialog, shows the progress. */
  busy?: boolean;
  /** A line about the selection, such as a limit that is reached. */
  note?: ReactNode;
  /**
   * The `notice` of `useFailureNotice`, for an action that did not work. It brings the bar with it,
   * because the menu of a row changes rows that aren't selected.
   */
  failure?: ReactNode;
  /** From `useSelectionResult`: what the last action did. It keeps the bar when it left no row. */
  result?: SelectionResultState;
  /** `SelectionBarAction` buttons, the most used first and Delete last. */
  children: ReactNode;
};

/**
 * What people can do with the rows they selected in a list. Put it right after the list, in the same
 * parent, and render it all the time: it shows itself once something is selected. It stays at the
 * bottom of the screen, so rows never move under the pointer. Pair it with `useRangeSelection`.
 */
export function SelectionBar({
  count,
  total,
  scope = "list",
  allSelected = count >= total,
  onSelectAll,
  onClear,
  progress = null,
  busy = false,
  note,
  failure,
  result,
  children,
}: SelectionBarProps) {
  const intl = useIntl();
  const barRef = useRef<HTMLDivElement>(null);
  const cameFromRef = useRef<HTMLElement | null>(null);
  const locked = busy || progress !== null;
  const shownResult = result?.shown ?? null;

  const returnFocus = () => {
    // The bar goes away, so focus goes back to the row it came from instead of the top of the page.
    if (barRef.current?.contains(document.activeElement)) {
      cameFromRef.current?.focus({ preventScroll: true });
    }
  };
  const clear = () => {
    returnFocus();
    result?.clear();
    onClear();
  };
  const dismissResult = () => {
    if (count === 0) returnFocus();
    result?.clear();
  };
  const selectAll = () => {
    onSelectAll();
    // This button goes away once everything is selected.
    barRef.current?.querySelector<HTMLElement>('[role="checkbox"]')?.focus();
  };

  useShortcutGroup(
    count > 0 && !locked
      ? {
          id: "selection",
          label: intl.formatMessage(messages.shortcuts),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            {
              id: "clear",
              label: intl.formatMessage(messages.clearSelection),
              keys: "esc",
              run: clear,
            },
            { id: "range", label: intl.formatMessage(messages.selectRange), keys: "shift+click" },
          ],
        }
      : null,
  );

  return (
    <>
      {/* Always there, because screen readers skip a live region that arrives with its text. */}
      <VisuallyHidden aria-live="polite">
        {count > 0 ? <FormattedMessage {...messages.announcement} values={{ count }} /> : null}
      </VisuallyHidden>
      {count > 0 || progress || shownResult || failure ? (
        <div
          ref={barRef}
          role="toolbar"
          aria-label={intl.formatMessage(messages.label)}
          aria-busy={locked || undefined}
          data-slot="selection-bar"
          onFocus={(event) => {
            const from = event.relatedTarget;
            if (from instanceof HTMLElement && !event.currentTarget.contains(from)) {
              cameFromRef.current = from;
            }
          }}
          className="sticky bottom-4 z-20 flex animate-in flex-wrap items-center gap-x-3 gap-y-2 rounded-xl bg-tooltip px-3 py-2 text-tooltip-foreground shadow-floating duration-150 ease-out fade-in-0 motion-safe:slide-in-from-bottom-2"
        >
          {failure ? <div className="min-w-0 basis-full">{failure}</div> : null}
          {shownResult ? (
            <div className={cn(ON_BAR, "min-w-0", count > 0 ? "basis-full" : "flex-1")}>
              <SelectionResultNotice result={shownResult} onDismiss={dismissResult} />
            </div>
          ) : null}
          {count > 0 ? (
            <div className={cn(ON_BAR, "flex flex-wrap items-center gap-x-3 gap-y-1")}>
              <Checkbox
                checked={allSelected ? true : "indeterminate"}
                disabled={locked}
                aria-label={intl.formatMessage(messages.toggleAll)}
                onCheckedChange={allSelected ? clear : onSelectAll}
              />
              <Text tagName="span" size="small" weight="medium" numeric="tabular">
                <FormattedMessage {...messages.selected} values={{ count }} />
              </Text>
              {allSelected ? null : (
                <Button
                  type="button"
                  size="sm"
                  variant="link"
                  height="content"
                  disabled={locked}
                  onClick={selectAll}
                >
                  <FormattedMessage {...selectAllMessages[scope]} values={{ total }} />
                </Button>
              )}
              <Button
                type="button"
                size="sm"
                variant="quiet"
                disabled={locked}
                aria-label={intl.formatMessage(messages.clearSelection)}
                onClick={clear}
              >
                <XIcon data-icon="inline-start" />
                <FormattedMessage {...messages.clear} />
              </Button>
              {note ? (
                <Box textSize="xsmall" textTone="subtle">
                  {note}
                </Box>
              ) : null}
            </div>
          ) : null}
          {progress ? (
            <div className={ON_BAR}>
              <OperationProgress {...progress} layout="inline" />
            </div>
          ) : null}
          <SelectionBarBusyContext value={locked}>
            {/* On a phone the actions scroll sideways: wrapped, they would cover the list. */}
            <div
              data-slot="selection-bar-actions"
              // Hidden, not taken away, when only a result is left: a menu in it may still close.
              hidden={count === 0 && !progress}
              className="ms-auto flex max-w-full items-center gap-2 [--ring:var(--tooltip-accent)] [&_button]:focus-visible:ring-ring max-sm:-mx-1 max-sm:-my-2 max-sm:overflow-x-auto max-sm:px-1 max-sm:py-2 sm:flex-wrap sm:justify-end"
            >
              {children}
            </div>
          </SelectionBarBusyContext>
        </div>
      ) : null}
    </>
  );
}

const iconToneClassNames = {
  primary: "[&>svg:first-child]:text-primary",
  success: "[&>svg:first-child]:text-success",
  warning: "[&>svg:first-child]:text-warning",
  critical: "[&>svg:first-child]:text-destructive",
} as const;

export type SelectionBarActionProps = Omit<
  ComponentProps<typeof Button>,
  "variant" | "size" | "type" | "tone"
> & {
  /** People find an action by its icon and color before they read it, so every action has one. */
  icon: ReactNode;
  /** The color of the icon, for what the action does to the rows. */
  tone?: keyof typeof iconToneClassNames;
  /** Red, for deleting. Put it last. */
  destructive?: boolean;
  /** Adds an arrow, for a button that opens a menu or a picker. */
  opensMenu?: boolean;
};

/** One action in a `SelectionBar`. Also works in the `render` of a menu or popover trigger. */
export function SelectionBarAction({
  icon,
  tone = "primary",
  destructive = false,
  opensMenu = false,
  disabled,
  children,
  ...props
}: SelectionBarActionProps) {
  const locked = useContext(SelectionBarBusyContext);
  return (
    <Button
      {...props}
      type="button"
      size="sm"
      variant={destructive ? "destructive" : "floating"}
      disabled={disabled || locked}
    >
      <span aria-hidden className={cn("contents", !destructive && iconToneClassNames[tone])}>
        {icon}
      </span>
      {children}
      {opensMenu ? <ButtonChevron /> : null}
    </Button>
  );
}
