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
import {
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
} from "react";
import { CaretUpDownIcon, ChecksIcon, XIcon } from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandItems,
  CommandList,
} from "@/components/ui/command";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import { MiddleCutText } from "@/components/ui/middle-cut-text";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
  type PopoverWidth,
} from "@/components/ui/popover";
import { propertyMenuMessages as messages } from "@/components/ui/property-menu.messages";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { useViewOnly, ViewOnlyValue } from "@/components/ui/view-only-fields";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

/**
 * A field as its icon and value, which fills in as a pill once it is pointed at or open. While it
 * is `empty`, `children` says what to do, such as "Assign", in grey.
 */
export function PropertyPill({
  icon,
  empty = false,
  showCaret = false,
  children,
  ...props
}: Omit<ComponentProps<typeof Button>, "variant" | "size" | "shape" | "tone"> & {
  icon?: ReactNode;
  empty?: boolean;
  /** Says that it opens a list. For a value beside its label, where nothing else says so. */
  showCaret?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="compact"
      shape="pill"
      data-slot="property-pill"
      width="shrink"
      align="start"
      weight="regular"
      tone={empty ? "muted" : undefined}
      disabledLook="plain"
      {...props}
    >
      {/* A field list counts on 8px of padding, 2px less than the button has. */}
      <span className="-mx-0.5 flex min-w-0 items-center gap-2 text-sm">
        {icon ? (
          // As wide as the icon of a `StatusPanelRow`, so all text starts on one line. A picture is a
          // little larger and reaches past it on both sides.
          <span
            aria-hidden
            className="flex w-3.5 shrink-0 items-center justify-center *:shrink-0 [&_svg:not([class*=size-])]:size-3.5 [&>[data-slot=avatar]]:size-4 [&>[data-slot=avatar]]:text-[0.5rem]"
          >
            {icon}
          </span>
        ) : null}
        <span className="min-w-0 truncate">{children}</span>
        {showCaret ? (
          <CaretUpDownIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
        ) : null}
      </span>
    </Button>
  );
}

export type PropertyMenuOption = {
  value: string;
  label: string;
  /** Shortens a long label in the middle, for file paths, which often differ at the end. */
  cutLabel?: "middle";
  /** Also found by these. */
  keywords?: readonly string[];
  icon?: ReactNode;
  /** At the end of the name's line, such as the languages a person knows. */
  labelEnd?: ReactNode;
  /** A word or two after the name. */
  detail?: ReactNode;
  /** A second line under the name: what choosing it does, or a person's email. */
  description?: ReactNode;
  /** Below both, such as how much a person has to do. */
  note?: ReactNode;
  /** Left out for a row that is an action, not a value. */
  checked?: boolean;
  onSelect: () => void;
};

export type PropertyMenuGroup = {
  id: string;
  heading?: string;
  options: readonly PropertyMenuOption[];
};

const LAST_NUMBER_KEY = 9;

/** With nothing typed yet, a number chooses the row that shows it. */
function chooseByNumber(event: KeyboardEvent<HTMLElement>) {
  if (event.metaKey || event.ctrlKey || event.altKey || !/^\d$/.test(event.key)) return;
  if (event.target instanceof HTMLInputElement && event.target.value) return;
  const row = event.currentTarget
    .querySelector(`[data-number-key="${event.key}"]`)
    ?.closest<HTMLElement>("[role=option]");
  if (!row) return;
  event.preventDefault();
  row.click();
}

/**
 * A field people change where it stands: a `PropertyPill` that opens a list to search. The first
 * rows can be chosen with a number.
 */
export function PropertyMenu({
  name,
  value,
  icon,
  empty = false,
  searchPlaceholder,
  shortcut,
  hint,
  groups,
  firstNumber = 1,
  loading = false,
  disabled = false,
  multiple = false,
  onSelectAll,
  onClear,
  showCaret = false,
  width = "sm",
  align = "start",
  trigger: ownTrigger,
  optionFromSearch,
  emptyMessage,
  onSearchChange,
  error,
  open: controlledOpen,
  onOpenChange,
}: {
  /** What the field is, said before its value: "Status: Open". */
  name: string;
  /** What the pill says: the value in words, or what to do while it is `empty`. */
  value: ReactNode;
  icon?: ReactNode;
  empty?: boolean;
  /** Names the list, such as "Change status…". */
  searchPlaceholder: string;
  /** The key that opens it. The page runs it, with `useShortcutGroup` and `open`. */
  shortcut?: string;
  /** A card shown on hover: what the pill leaves out. */
  hint?: ReactNode;
  groups: readonly PropertyMenuGroup[];
  /** 0 when the first row clears the field. */
  firstNumber?: 0 | 1;
  loading?: boolean;
  disabled?: boolean;
  /** The list stays open after a choice, so that several can be made. */
  multiple?: boolean;
  /** Adds a row that chooses everything. Leave it out while everything is chosen. */
  onSelectAll?: () => void;
  /** Adds a row that empties the field. Leave it out while nothing is chosen. */
  onClear?: () => void;
  showCaret?: boolean;
  /** How wide the list is. File paths need `2xl`. */
  width?: PopoverWidth;
  align?: "start" | "center" | "end";
  /**
   * Opens the list instead of the pill, such as a button for several things at once. It brings its
   * own icon, value and name.
   */
  trigger?: ReactElement;
  /** A row for what is typed, such as a locale that the list doesn't have. */
  optionFromSearch?: (query: string) => PropertyMenuOption | null;
  /** Says why there is nothing to choose, when that is so before anything is typed. */
  emptyMessage?: string;
  /**
   * What is typed, for a list that is searched somewhere else. The rows are still matched by it, so
   * a row that is found by something else than its name needs that in its `keywords`.
   */
  onSearchChange?: (search: string) => void;
  /** Why some rows are missing, such as people who didn't load. Shown above the rest. */
  error?: string | null;
  /** Leave out `open` when nothing else opens it, such as a shortcut. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const intl = useIntl();
  const viewOnly = useViewOnly();
  const [ownOpen, setOwnOpen] = useState(false);
  const [query, setQuery] = useState("");
  const open = controlledOpen ?? ownOpen;
  const changeQuery = (next: string) => {
    setQuery(next);
    onSearchChange?.(next);
  };
  const changeOpen = (next: boolean) => {
    setOwnOpen(next);
    if (!next) changeQuery("");
    onOpenChange?.(next);
  };
  if (viewOnly) {
    return (
      <span className={cn("flex min-w-0", showCaret && "ps-2")}>
        <ViewOnlyValue label={intl.formatMessage(messages.name, { name })} icon={icon}>
          {empty ? null : value}
        </ViewOnlyValue>
      </span>
    );
  }
  const typedOption = query.trim() ? optionFromSearch?.(query.trim()) : null;
  const actions: PropertyMenuOption[] = [
    ...(onSelectAll
      ? [
          {
            value: "select-all",
            label: intl.formatMessage(messages.selectAll),
            icon: <ChecksIcon />,
            onSelect: onSelectAll,
          },
        ]
      : []),
    ...(onClear
      ? [
          {
            value: "clear-all",
            label: intl.formatMessage(messages.clear),
            icon: <XIcon />,
            onSelect: onClear,
          },
        ]
      : []),
  ];
  const shown = [
    { id: "actions", options: actions } satisfies PropertyMenuGroup,
    ...groups,
    { id: "from-search", options: typedOption ? [typedOption] : [] } satisfies PropertyMenuGroup,
  ].filter(({ options }) => options.length > 0);
  const numbers = new Map(
    shown
      .filter(({ id }) => id !== "actions")
      .flatMap(({ options }) => options)
      .map((option, index) => [option.value, index + firstNumber] as const),
  );

  const trigger = ownTrigger ? (
    <PopoverTrigger render={ownTrigger} />
  ) : (
    <PopoverTrigger
      render={<PropertyPill icon={icon} empty={empty} showCaret={showCaret} disabled={disabled} />}
    >
      <VisuallyHidden>{intl.formatMessage(messages.name, { name })}</VisuallyHidden> {value}
    </PopoverTrigger>
  );

  return (
    <Popover open={open} onOpenChange={changeOpen}>
      {hint ? (
        <HoverCard disabled={open || disabled}>
          <HoverCardTrigger render={trigger} />
          <HoverCardContent side="inline-start" align="start" width="auto" padding="1.5u">
            {hint}
          </HoverCardContent>
        </HoverCard>
      ) : (
        trigger
      )}
      <PopoverContent align={align} width={width} padding="0" sideOffset={4}>
        <Command onKeyDownCapture={chooseByNumber} query={query} onQueryChange={changeQuery}>
          <CommandInput
            placeholder={searchPlaceholder}
            trailing={shortcut ? <Shortcut keys={shortcut} /> : null}
          />
          {error ? (
            <div role="alert" className="border-b border-border px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}
          <CommandList
            aria-label={name}
            aria-multiselectable={multiple || undefined}
            maxHeight={
              shown.some((group) => group.options.some((option) => option.note))
                ? "large"
                : "medium"
            }
          >
            {shown.map((group) => (
              <CommandGroup key={group.id} heading={group.heading}>
                <CommandItems
                  items={group.options}
                  search={({ label, keywords }) => ({ label, keywords })}
                >
                  {(option) => {
                    const number = numbers.get(option.value);
                    return (
                      <CommandItem
                        key={option.value}
                        value={option.value}
                        checked={option.checked}
                        trailing={
                          number === undefined ? undefined : number <= LAST_NUMBER_KEY ? (
                            <kbd
                              data-number-key={number}
                              aria-hidden
                              className={cn(
                                "w-3 text-end font-sans text-xs text-subtle-foreground tabular-nums",
                                option.checked === undefined && "ms-auto",
                              )}
                            >
                              {number}
                            </kbd>
                          ) : (
                            <span className="w-3" />
                          )
                        }
                        onSelect={() => {
                          if (!multiple) changeOpen(false);
                          option.onSelect();
                        }}
                      >
                        <span aria-hidden className={option.note ? "self-start" : "contents"}>
                          {option.icon}
                        </span>
                        <span className={cn("min-w-0", option.labelEnd && "flex-1")}>
                          <span className="flex min-w-0 items-center gap-2">
                            {option.cutLabel === "middle" ? (
                              <MiddleCutText>{option.label}</MiddleCutText>
                            ) : (
                              <span dir="auto" lang="" className="min-w-0 truncate">
                                {option.label}
                              </span>
                            )}
                            {option.labelEnd ? (
                              <span className="ms-auto shrink-0 text-xs text-muted-foreground">
                                {option.labelEnd}
                              </span>
                            ) : null}
                          </span>
                          {option.description ? (
                            <span className="block truncate text-xs text-muted-foreground">
                              {option.description}
                            </span>
                          ) : null}
                          {option.note ? (
                            <span className="block pt-0.5 empty:hidden">{option.note}</span>
                          ) : null}
                        </span>
                        {option.detail ? (
                          <span className="shrink-0 text-xs text-subtle-foreground">
                            {option.detail}
                          </span>
                        ) : null}
                      </CommandItem>
                    );
                  }}
                </CommandItems>
              </CommandGroup>
            ))}
          </CommandList>
          <CommandEmpty>
            {loading
              ? intl.formatMessage(messages.loading)
              : emptyMessage && shown.length === 0
                ? emptyMessage
                : intl.formatMessage(messages.empty)}
          </CommandEmpty>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
