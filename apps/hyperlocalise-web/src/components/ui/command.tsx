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
import * as SDK from "@ui-sdk/react/command";
import { CheckIcon, MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { ScrollArea } from "@/components/ui/scroll-area";
import { commandMenuMessages } from "@/components/ui/command-menu/command-menu.messages";
import {
  rankSearchItems,
  scoreSearchItem,
  type SearchableItem,
} from "@/components/ui/command-search";
import { InputGroup, InputGroupAddon } from "@/components/ui/input-group";
import { cn } from "@/lib/primitives/cn";

type SlotProps<T extends React.ElementType> = Omit<
  React.ComponentProps<T>,
  "className" | "children"
> & {
  className?: string;
  children?: React.ReactNode;
};

type CommandProps = Pick<
  SDK.CommandProps,
  "query" | "defaultQuery" | "onQueryChange" | "autoHighlight" | "loop" | "status" | "onLoadMore"
> &
  Omit<React.ComponentProps<"div">, "value" | "defaultValue" | "onChange" | "onSelect"> & {
    /** Pass false when the rows are already filtered, such as by a server. */
    filter?: false;
  };

/** The values of the rows that can't be chosen, which the best match must skip. */
const DisabledItemsContext = React.createContext<Set<string> | null>(null);

/** The text the rows are filtered by, or an empty string while they keep the caller's order. */
const RankingQueryContext = React.createContext("");

/** What search reads for the row that `CommandItems` is rendering. */
const RowSearchContext = React.createContext<SearchableItem | null>(null);

/**
 * A search field over a list of rows, most often in a popover. A row is found by its text and its
 * `keywords`. Render rows from data with `CommandItems`, so the best matches come first. To choose a value for a form field, use Select or Combobox instead.
 */
function Command({
  className,
  children,
  filter,
  query: queryProp,
  defaultQuery = "",
  onQueryChange,
  ...props
}: CommandProps) {
  const intl = useIntl();
  const [controller] = React.useState(() => SDK.createCommandController());
  const [ownQuery, setOwnQuery] = React.useState(defaultQuery);
  const query = queryProp ?? ownQuery;
  // ui-sdk filters by the text from before an IME composition until it ends, so ranking does too.
  const [composingFrom, setComposingFrom] = React.useState<string | null>(null);
  const [disabledItems] = React.useState(() => new Set<string>());
  const [matches] = React.useState(() => ({ query: "", scores: new Map<string, number>() }));

  const scoreItem = React.useCallback(
    (item: { value: string; label: string; keywords?: string[] }, text: string) => {
      if (matches.query !== text) {
        matches.query = text;
        matches.scores.clear();
      }
      const score = scoreSearchItem(item, text);
      matches.scores.set(item.value, score);
      return score;
    },
    [matches],
  );

  // ui-sdk highlights the first match, which is not the best one when it is in a later group or below
  // a fixed row, such as "Unassigned". Enter should run the best one.
  React.useLayoutEffect(() => {
    if (filter === false || !query.trim() || matches.query !== query) {
      return;
    }
    const first = controller.getValue();
    if (first === null) {
      return;
    }
    let best = first;
    for (const [value, score] of matches.scores) {
      if (score > (matches.scores.get(best) ?? 0) && !disabledItems.has(value)) {
        best = value;
      }
    }
    if (best !== first) {
      controller.setValue(best);
    }
  }, [controller, disabledItems, filter, matches, query]);

  return (
    <DisabledItemsContext value={disabledItems}>
      <SDK.Command
        controller={controller}
        filter={filter ?? scoreItem}
        query={query}
        onQueryChange={(next, details) => {
          setOwnQuery(next);
          setComposingFrom((from) => (details.composing ? (from ?? query) : null));
          onQueryChange?.(next, details);
        }}
        pendingAnnouncement={intl.formatMessage(commandMenuMessages.pending)}
        announcement={(change) =>
          change.type === "results" && !change.loading
            ? intl.formatMessage(commandMenuMessages.resultCount, { count: change.count })
            : null
        }
        className={cn(
          "flex size-full flex-col overflow-hidden rounded-lg bg-popover p-1 text-popover-foreground",
          className,
        )}
        {...props}
      >
        <RankingQueryContext value={filter === false ? "" : (composingFrom ?? query)}>
          {children}
        </RankingQueryContext>
      </SDK.Command>
    </DisabledItemsContext>
  );
}

/** The search field. Its placeholder also names it, unless it has an `aria-label`. */
function CommandInput({
  className,
  placeholder,
  trailing,
  ...props
}: SlotProps<typeof SDK.CommandInput> & {
  /** At the end of the field, such as the `Shortcut` that opens this list. */
  trailing?: React.ReactNode;
}) {
  return (
    <div data-slot="command-input-wrapper" className="p-1 pb-0">
      <InputGroup className="h-9 bg-input/30">
        <SDK.CommandInput
          placeholder={placeholder}
          aria-label={placeholder}
          className={cn(
            "w-full text-sm outline-hidden disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
          {...props}
        />
        <InputGroupAddon>
          <MagnifyingGlassIcon className="size-4 shrink-0 opacity-50" />
        </InputGroupAddon>
        {trailing ? <InputGroupAddon align="inline-end">{trailing}</InputGroupAddon> : null}
      </InputGroup>
    </div>
  );
}

/** Holds groups and rows only. Messages, spinners and buttons go next to it, not in it. */
function CommandList(props: Omit<SlotProps<typeof SDK.CommandList>, "className">) {
  return (
    <ScrollArea overscroll="contain" maxHeight="medium" list={<SDK.CommandList {...props} />} />
  );
}

/** Shows while no row matches. Goes after `CommandList`, and screen readers read it out. */
function CommandEmpty({ className, children, ...props }: SlotProps<typeof SDK.CommandEmpty>) {
  return (
    <SDK.CommandEmpty {...props}>
      {(state) =>
        state.empty ? (
          <div className={cn("py-6 text-center text-sm", className)}>{children}</div>
        ) : null
      }
    </SDK.CommandEmpty>
  );
}

function CommandGroup({
  className,
  heading,
  children,
  ...props
}: SlotProps<typeof SDK.CommandGroup> & { heading?: React.ReactNode }) {
  return (
    <SDK.CommandGroup className={cn("overflow-hidden p-1 text-foreground", className)} {...props}>
      {heading ? (
        <SDK.CommandGroupLabel className="px-3 py-2 text-xs font-medium text-muted-foreground">
          {heading}
        </SDK.CommandGroupLabel>
      ) : null}
      {children}
    </SDK.CommandGroup>
  );
}

function CommandSeparator({ className, ...props }: SlotProps<typeof SDK.CommandSeparator>) {
  return <SDK.CommandSeparator className={cn("my-1 h-px bg-border-faint", className)} {...props} />;
}

/**
 * Renders rows, or groups of rows, from data. While someone types, the best matches come first, and
 * equal matches keep the order of `items`.
 */
function CommandItems<T>({
  items,
  search,
  children,
}: {
  items: readonly T[];
  /** What search reads for a row, in place of its text. For a group, the same for each of its rows. */
  search: (item: T) => SearchableItem | readonly SearchableItem[];
  /** Returns a `CommandItem`, or a `CommandGroup`, with a `key`. */
  children: (item: T) => React.ReactElement;
}) {
  const query = React.use(RankingQueryContext);
  const rows = items.map((item) => ({ item, search: search(item) }));
  return rankSearchItems(rows, query).map((row) => {
    const element = children(row.item);
    return (
      <RowSearchContext key={element.key} value={isSearchableItem(row.search) ? row.search : null}>
        {element}
      </RowSearchContext>
    );
  });
}

function isSearchableItem(
  search: SearchableItem | readonly SearchableItem[],
): search is SearchableItem {
  return "label" in search;
}

function CommandItem({
  className,
  children,
  value,
  checked,
  disabled,
  trailing,
  ...props
}: Omit<SlotProps<typeof SDK.CommandItem>, "value"> & {
  /** Identifies the row, so each one needs its own. Search doesn't read it. */
  value: string;
  /** For rows that are on or off. Keeps room for the check mark while off. */
  checked?: boolean;
  /** At the end of the row, after the check mark. */
  trailing?: React.ReactNode;
}) {
  const disabledItems = React.use(DisabledItemsContext);
  const search = React.use(RowSearchContext);
  React.useLayoutEffect(() => {
    if (!disabled) {
      return;
    }
    disabledItems?.add(value);
    return () => void disabledItems?.delete(value);
  }, [disabled, disabledItems, value]);

  return (
    <SDK.CommandItem
      value={value}
      label={search?.label}
      keywords={search?.keywords ? [...search.keywords] : undefined}
      disabled={disabled}
      aria-checked={checked}
      className={cn(
        "group/command-item relative flex cursor-default items-center gap-2 rounded-lg px-3 py-2 text-sm outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4 data-highlighted:*:[svg]:text-foreground",
        className,
      )}
      {...props}
    >
      {children}
      {checked === undefined ? null : (
        <CheckIcon aria-hidden className={cn("ms-auto", !checked && "invisible")} />
      )}
      {trailing}
    </SDK.CommandItem>
  );
}

function CommandShortcut({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="command-shortcut"
      // Keys read left to right in every language. Otherwise ⌘S shows as S⌘.
      dir="ltr"
      className={cn(
        "ms-auto text-xs tracking-widest text-muted-foreground group-data-highlighted/command-item:text-foreground",
        className,
      )}
      {...props}
    />
  );
}

export {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItems,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
};
