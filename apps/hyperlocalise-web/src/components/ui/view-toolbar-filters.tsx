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
import {
  CaretDownIcon,
  CheckIcon,
  FunnelSimpleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  XIcon,
} from "@phosphor-icons/react";
import { isComposing } from "@ui-sdk/core";
import { observer } from "mobx-react-lite";
import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { FormattedMessage, useIntl } from "react-intl";

import { BackIcon, NextIcon } from "@/components/ui/app-icons";
import { Button } from "@/components/ui/button";
import { LoadError } from "@/components/ui/load-error";
import { LoadingRows } from "@/components/ui/loading-shapes";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Shortcut, ShortcutHint } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { useFocusAfterRemoval } from "@/components/ui/use-focus-after-removal";
import { cn } from "@/lib/primitives/cn";

import type {
  ViewToolbarActiveFilter,
  ViewToolbarFilterCategory,
  ViewToolbarFilterOption,
  ViewToolbarQuickFilter,
  ViewToolbarVariant,
} from "./view-toolbar";
import { matchFilterQuery } from "./view-toolbar-filter-search";
import { viewToolbarMessages } from "./view-toolbar.messages";
import { ViewToolbarTooltipBody } from "./view-toolbar-trigger";
import { ViewToolbarFilterMenuUiStore } from "./view-toolbar-ui-store";

type SelectedValues<TField extends string> = Readonly<Partial<Record<TField, readonly string[]>>>;

/** A short list is read faster than it is searched. */
const SEARCHABLE_OPTION_COUNT = 7;
/** Space kept between the flyout and the window's edge. */
const FLYOUT_WINDOW_GAP = 8;

const ROW_CLASS =
  "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-start text-sm text-foreground outline-none transition-colors duration-feedback ease-out-quint focus-visible:bg-accent [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent";

/** Moves focus between a panel's search box and its rows, as in any menu. */
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  if (isComposing(event)) return;
  const step = event.key === "ArrowDown" ? 1 : event.key === "ArrowUp" ? -1 : 0;
  if (step === 0) return;
  const stops = [
    ...event.currentTarget.querySelectorAll<HTMLElement>("[data-filter-search], [data-filter-row]"),
  ];
  const current = stops.indexOf(document.activeElement as HTMLElement);
  if (current === -1) return;
  event.preventDefault();
  event.stopPropagation();
  stops[(current + step + stops.length) % stops.length]?.focus();
}

function FilterSearch({
  value,
  label,
  onChange,
  onEnter,
  shortcut,
}: {
  value: string;
  label: string;
  onChange: (value: string) => void;
  onEnter?: () => void;
  shortcut?: string | null;
}) {
  return (
    <div className="mb-1 flex items-center gap-2 border-b border-border px-2.5 pt-1 pb-2">
      <MagnifyingGlassIcon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      <input
        type="text"
        data-filter-search=""
        aria-label={label}
        placeholder={label}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !isComposing(event)) {
            event.preventDefault();
            onEnter?.();
          }
        }}
        className="min-w-0 flex-1 bg-transparent text-sm text-foreground outline-none placeholder:text-muted-foreground"
      />
      {shortcut && !value ? <Shortcut keys={shortcut} /> : null}
    </div>
  );
}

function EmptyRow({ children }: { children: ReactNode }) {
  return <div className="px-2.5 py-4 text-center text-sm text-muted-foreground">{children}</div>;
}

/** One value. Several can be ticked, unless the field takes one, which shows a check at the end. */
function OptionRow({
  option,
  fieldLabel,
  checked,
  one,
  onToggle,
}: {
  option: ViewToolbarFilterOption;
  /** Set in search results, where the value stands apart from its field. */
  fieldLabel?: string;
  checked: boolean;
  one: boolean;
  onToggle: () => void;
}) {
  return (
    <Tooltip whenTruncated>
      <TooltipTrigger
        render={
          <button
            type="button"
            data-filter-row=""
            role={one ? "menuitemradio" : "menuitemcheckbox"}
            aria-checked={checked}
            onClick={onToggle}
            className={ROW_CLASS}
          />
        }
      >
        {one ? null : (
          <span
            className={cn(
              "flex size-4 shrink-0 items-center justify-center rounded-sm border transition-colors duration-feedback",
              checked
                ? "border-primary-solid bg-primary-solid text-primary-foreground"
                : "border-input bg-background",
            )}
          >
            {checked ? <CheckIcon className="size-3.5" weight="bold" aria-hidden /> : null}
          </span>
        )}
        {option.icon ? <span className="shrink-0">{option.icon}</span> : null}
        <span className="min-w-0 flex-1 truncate">
          {fieldLabel ? <span className="text-muted-foreground">{fieldLabel} </span> : null}
          {option.label}
          {option.description ? (
            <span className="block truncate text-xs text-muted-foreground">
              {option.description}
            </span>
          ) : null}
        </span>
        {option.badge ? (
          <span className="shrink-0 rounded-full border border-primary-border/60 bg-primary-muted px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap text-primary">
            {option.badge}
          </span>
        ) : null}
        {one && checked ? (
          <CheckIcon className="size-4 shrink-0 text-primary" weight="bold" aria-hidden />
        ) : null}
      </TooltipTrigger>
      <TooltipContent>{option.label}</TooltipContent>
    </Tooltip>
  );
}

/** A field's values, with a search box when there are many. */
function OptionList<TField extends string>({
  category,
  selected,
  onToggle,
}: {
  category: ViewToolbarFilterCategory<TField>;
  selected: readonly string[];
  onToggle: (value: string) => void;
}) {
  const intl = useIntl();
  const { onSearch, loadError } = category;
  const listRef = useRef<HTMLDivElement>(null);
  const [query, setQuery] = useState("");
  const wanted = query.trim().toLowerCase();
  const options = onSearch
    ? category.options
    : category.options.filter((option) => option.label.toLowerCase().includes(wanted));
  const first = options[0];
  const endSearch = useEffectEvent(() => {
    if (query) onSearch?.("");
  });
  useEffect(() => () => endSearch(), []);
  return (
    <div ref={listRef} onKeyDown={moveFocus}>
      {onSearch || category.options.length >= SEARCHABLE_OPTION_COUNT ? (
        <FilterSearch
          value={query}
          label={intl.formatMessage(viewToolbarMessages.filterOptionsPlaceholder, {
            field: category.label.toLowerCase(),
          })}
          onChange={(next) => {
            setQuery(next);
            onSearch?.(next);
          }}
          onEnter={() => {
            if (wanted && first) onToggle(first.value);
          }}
        />
      ) : null}
      {loadError ? (
        <LoadError
          size="compact"
          frame="none"
          title={loadError.title}
          onRetry={() => {
            // The button goes away while it loads, so focus moves on to the search first.
            listRef.current?.querySelector<HTMLElement>("[data-filter-search]")?.focus();
            loadError.onRetry();
          }}
        />
      ) : null}
      <ScrollArea maxHeight="medium" overscroll="contain" tabStop={false}>
        {options.length > 0 ? (
          <div role="menu" aria-label={category.label} className="flex flex-col">
            {options.map((option) => (
              <OptionRow
                key={option.value}
                option={option}
                checked={selected.includes(option.value)}
                one={category.choice === "one"}
                onToggle={() => onToggle(option.value)}
              />
            ))}
          </div>
        ) : null}
        {category.loading ? (
          <LoadingRows
            label={intl.formatMessage(viewToolbarMessages.loadingOptions)}
            rows={4}
            density="compact"
            icon
          />
        ) : options.length === 0 && !category.footer && !loadError ? (
          <EmptyRow>
            {category.emptyLabel ?? intl.formatMessage(viewToolbarMessages.noMatchingOptions)}
          </EmptyRow>
        ) : null}
      </ScrollArea>
      {category.footer ? (
        <div className="mt-1 border-t border-border px-2.5 pt-2 pb-1.5">{category.footer}</div>
      ) : null}
    </div>
  );
}

/** The values beside a field: the name of one, or how many there are. */
function selectedSummary(
  category: ViewToolbarFilterCategory,
  selected: readonly string[],
  formatNumber: (value: number) => string,
) {
  if (selected.length === 0) return null;
  if (selected.length > 1) return formatNumber(selected.length);
  const option = category.options.find(({ value }) => value === selected[0]);
  if (!option) return formatNumber(1);
  return (
    <>
      {option.icon ? <span className="shrink-0">{option.icon}</span> : null}
      <span className="truncate">{option.label}</span>
    </>
  );
}

function CategoryRow<TField extends string>({
  category,
  summary,
  open,
  onHover,
  onOpen,
}: {
  category: ViewToolbarFilterCategory<TField>;
  summary: ReactNode;
  open: boolean;
  onHover?: (row: HTMLElement) => void;
  onOpen: (row: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      data-filter-row=""
      data-filter-field={category.id}
      role="menuitem"
      aria-haspopup="menu"
      aria-expanded={open}
      onMouseEnter={(event) => onHover?.(event.currentTarget)}
      onClick={(event) => onOpen(event.currentTarget)}
      onKeyDown={(event) => {
        const inward =
          getComputedStyle(event.currentTarget).direction === "rtl" ? "ArrowLeft" : "ArrowRight";
        if (event.key === inward) {
          event.preventDefault();
          onOpen(event.currentTarget);
        }
      }}
      className={cn(ROW_CLASS, open && "bg-accent")}
    >
      {category.icon ? (
        <span className={cn("shrink-0", summary ? "text-primary" : "text-muted-foreground")}>
          {category.icon}
        </span>
      ) : null}
      <span className="shrink-0">{category.label}</span>
      <span
        className={cn(
          "ms-auto inline-flex min-w-0 items-center gap-1 ps-2 text-xs font-medium tabular-nums",
          // Blue is too faint on the open row's background in dark mode.
          open ? "text-foreground" : "text-primary",
        )}
      >
        {summary}
      </span>
      <NextIcon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
    </button>
  );
}

type FilterMenuPanelProps<TField extends string> = {
  ui: ViewToolbarFilterMenuUiStore;
  categories: readonly ViewToolbarFilterCategory<TField>[];
  selectedValues: SelectedValues<TField>;
  onToggleValue: (field: TField, value: string) => void;
  quickFilters?: readonly ViewToolbarQuickFilter[];
  shortcutKey?: string | null;
};

/** What the filter menu shows: the search, the fields, and the open field's values beside them. */
const FilterMenuPanel = observer(function FilterMenuPanel<TField extends string>({
  ui,
  categories,
  selectedValues,
  onToggleValue,
  quickFilters,
  shortcutKey,
}: FilterMenuPanelProps<TField>) {
  const intl = useIntl();
  const panelRef = useRef<HTMLDivElement>(null);
  const flyoutRef = useRef<HTMLDivElement>(null);
  const { activeCategory, isNarrow, query, flyoutTop } = ui;
  const active = categories.find((category) => category.id === activeCategory);
  const matches = matchFilterQuery(categories, query);
  const searching = query.trim().length > 0;
  const main = categories.filter((category) => !category.secondary);
  const secondary = categories.filter((category) => category.secondary);

  // The flyout starts level with its field, moves up when it would leave the window, and changes
  // side when there is no room for it.
  useLayoutEffect(() => {
    const flyout = flyoutRef.current;
    const panel = panelRef.current;
    const view = flyout?.ownerDocument.defaultView;
    if (!flyout || !panel || !view) return;
    const edges = panel.getBoundingClientRect();
    const rtl = view.getComputedStyle(panel).direction === "rtl";
    const room = rtl ? view.innerWidth - edges.right : edges.left;
    flyout.dataset.side = room < flyout.offsetWidth + FLYOUT_WINDOW_GAP * 2 ? "end" : "start";
    flyout.style.top = `${flyoutTop}px`;
    const over = edges.top + flyoutTop + flyout.offsetHeight + FLYOUT_WINDOW_GAP - view.innerHeight;
    if (over > 0) flyout.style.top = `${flyoutTop - over}px`;
  });

  /** Measured, because the fields can scroll. */
  function rowTop(row: HTMLElement) {
    const top = panelRef.current?.getBoundingClientRect().top ?? 0;
    return row.getBoundingClientRect().top - top;
  }

  function openCategory(category: ViewToolbarFilterCategory<TField>, row: HTMLElement) {
    category.onOpen?.();
    ui.openCategory(category.id, rowTop(row));
    // The values take the focus once they are drawn.
    requestAnimationFrame(() =>
      panelRef.current
        ?.querySelector<HTMLElement>(
          "[data-filter-values] [data-filter-search], [data-filter-values] [data-filter-row]",
        )
        ?.focus(),
    );
  }

  function leaveCategory() {
    const field = ui.activeCategory;
    ui.leaveCategory();
    requestAnimationFrame(() =>
      panelRef.current
        ?.querySelector<HTMLElement>(`[data-filter-field="${CSS.escape(field ?? "")}"]`)
        ?.focus(),
    );
  }

  function values(category: ViewToolbarFilterCategory<TField>) {
    return (
      <div
        data-filter-values=""
        onKeyDown={(event) => {
          const input = event.target instanceof HTMLInputElement ? event.target : null;
          // Arrow keys move the cursor in a date, and in a search that has text.
          const typing =
            input !== null && (input.value !== "" || !("filterSearch" in input.dataset));
          const outward =
            getComputedStyle(event.currentTarget).direction === "rtl" ? "ArrowRight" : "ArrowLeft";
          if (event.key === "Escape" || (event.key === outward && !typing)) {
            event.preventDefault();
            event.stopPropagation();
            leaveCategory();
          }
        }}
      >
        <OptionList
          key={category.id}
          category={category}
          selected={selectedValues[category.id] ?? []}
          onToggle={(value) => onToggleValue(category.id, value)}
        />
      </div>
    );
  }

  function rows(list: readonly ViewToolbarFilterCategory<TField>[]) {
    return list.map((category) => (
      <CategoryRow
        key={category.id}
        category={category}
        summary={selectedSummary(category, selectedValues[category.id] ?? [], (value) =>
          intl.formatNumber(value),
        )}
        open={activeCategory === category.id}
        onHover={
          isNarrow
            ? undefined
            : (row) => {
                category.onOpen?.();
                ui.openCategory(category.id, rowTop(row));
              }
        }
        onOpen={(row) => openCategory(category, row)}
      />
    ));
  }

  function chooseFirstMatch() {
    const first = matches[0];
    if (first?.option) {
      onToggleValue(first.category.id, first.option.value);
    } else if (first) {
      panelRef.current?.querySelector<HTMLElement>("[data-filter-field]")?.click();
    }
  }

  if (isNarrow && active) {
    return (
      <div ref={panelRef} className="flex flex-col gap-1 p-1.5">
        <Button
          type="button"
          variant="ghost"
          size="compact"
          selfAlign="start"
          onClick={leaveCategory}
          aria-label={intl.formatMessage(viewToolbarMessages.backToCategories)}
        >
          <BackIcon data-icon="inline-start" aria-hidden />
          {active.label}
        </Button>
        {values(active)}
      </div>
    );
  }

  return (
    // The flyout is placed from this box, which is as large as the popover.
    <div ref={panelRef} className="relative p-1.5">
      {!isNarrow && active ? (
        <div
          ref={flyoutRef}
          role="group"
          aria-label={active.label}
          className="absolute z-10 w-72 data-[side=end]:start-full data-[side=end]:ms-1.5 data-[side=start]:end-full data-[side=start]:me-1.5 origin-top-right rounded-2xl bg-popover p-1.5 text-popover-foreground shadow-floating ring-1 ring-border transition-[opacity,transform] duration-enter ease-out-quint motion-reduce:transition-[opacity] rtl:origin-top-left starting:opacity-0 motion-safe:starting:scale-95"
        >
          {values(active)}
        </div>
      ) : null}
      <div onKeyDown={moveFocus}>
        <FilterSearch
          value={query}
          label={intl.formatMessage(viewToolbarMessages.filterBy)}
          shortcut={shortcutKey}
          onChange={(value) => {
            ui.setQuery(value);
            // Values that load on demand have to be there to be found.
            if (value.trim()) for (const category of categories) category.onOpen?.();
          }}
          onEnter={searching ? chooseFirstMatch : undefined}
        />
        {!searching && quickFilters && quickFilters.length > 0 ? (
          <div className="flex flex-col gap-1.5 px-2.5 pt-1 pb-2">
            <div className="text-2xs font-medium text-muted-foreground">
              {intl.formatMessage(viewToolbarMessages.quickFilters)}
            </div>
            <div className="flex flex-wrap gap-1.5">
              {quickFilters.map((filter) => (
                <button
                  key={filter.id}
                  type="button"
                  aria-pressed={filter.active}
                  onClick={filter.onToggle}
                  className={cn(
                    "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors duration-feedback ease-out-quint",
                    filter.active
                      ? filter.tone === "warning"
                        ? "border-warning-border bg-warning-muted text-warning"
                        : "border-primary-border bg-primary-muted text-primary"
                      : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                  )}
                >
                  {filter.icon ? <span className="shrink-0">{filter.icon}</span> : null}
                  <span className="truncate">{filter.label}</span>
                </button>
              ))}
            </div>
          </div>
        ) : null}
        {searching ? (
          matches.length > 0 ? (
            <ScrollArea maxHeight="large" overscroll="contain" tabStop={false}>
              <div
                role="menu"
                aria-label={intl.formatMessage(viewToolbarMessages.filterAriaLabel)}
                className="flex flex-col"
              >
                {matches.map(({ category, option }) =>
                  option ? (
                    <OptionRow
                      key={`${category.id}:${option.value}`}
                      option={option}
                      fieldLabel={category.label}
                      checked={selectedValues[category.id]?.includes(option.value) ?? false}
                      one={category.choice === "one"}
                      onToggle={() => onToggleValue(category.id, option.value)}
                    />
                  ) : (
                    rows([category])
                  ),
                )}
              </div>
            </ScrollArea>
          ) : (
            <EmptyRow>{intl.formatMessage(viewToolbarMessages.noMatchingFilters)}</EmptyRow>
          )
        ) : (
          <ScrollArea maxHeight="screen" overscroll="contain" tabStop={false}>
            <div
              role="menu"
              aria-label={intl.formatMessage(viewToolbarMessages.filterAriaLabel)}
              className="flex flex-col"
            >
              {rows(main)}
              {main.length > 0 && secondary.length > 0 ? (
                <div role="separator" className="mx-2.5 my-1 h-px bg-border" />
              ) : null}
              {rows(secondary)}
              {categories.length === 0 ? (
                <EmptyRow>{intl.formatMessage(viewToolbarMessages.noMatchingOptions)}</EmptyRow>
              ) : null}
            </div>
          </ScrollArea>
        )}
      </div>
    </div>
  );
}) as <TField extends string>(props: FilterMenuPanelProps<TField>) => ReactElement;

function useNarrowScreen(ui: ViewToolbarFilterMenuUiStore) {
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => ui.setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [ui]);
}

export type ViewToolbarFilterMenuProps<TField extends string = string> = {
  categories: readonly ViewToolbarFilterCategory<TField>[];
  selectedValues: SelectedValues<TField>;
  onToggleValue: (field: TField, value: string) => void;
  quickFilters?: readonly ViewToolbarQuickFilter[];
  activeCount: number;
  /** Shown in the active pill instead of the count, for menus whose filter has one name. */
  activeLabel?: string;
  shortcutKey?: string | null;
  ariaLabel?: string;
  /** The menu's button, for `filterButtonRef` of `ViewToolbarActiveFilters`. */
  buttonRef?: RefObject<HTMLButtonElement | null>;
};

/**
 * The one way to filter a list. Its button opens a menu of fields, with the values of a field beside
 * it, or in its place on a phone. The search finds fields and values. A value counts as soon as it
 * is chosen. Put every field here rather than in a dialog or in dropdowns beside the menu, and mark
 * those that are needed less often `secondary`.
 */
export const ViewToolbarFilterMenu = observer(function ViewToolbarFilterMenu<
  TField extends string = string,
>({
  categories,
  selectedValues,
  onToggleValue,
  quickFilters,
  activeCount,
  activeLabel,
  shortcutKey = "f",
  ariaLabel,
  buttonRef,
}: ViewToolbarFilterMenuProps<TField>) {
  const intl = useIntl();
  const [ui] = useState(() => new ViewToolbarFilterMenuUiStore());
  const filterLabel = ariaLabel ?? intl.formatMessage(viewToolbarMessages.filterAriaLabel);
  useNarrowScreen(ui);

  useShortcutGroup(
    shortcutKey
      ? {
          id: "page",
          label: intl.formatMessage(shortcutsMessages.thisPage),
          priority: SHORTCUT_PRIORITY.page,
          shortcuts: [
            {
              id: "filter",
              label: filterLabel,
              keys: shortcutKey,
              run: () => ui.toggleFromShortcut(),
            },
          ],
        }
      : null,
  );

  return (
    <Popover open={ui.open} onOpenChange={(open) => ui.setOpen(open)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              ref={buttonRef}
              render={
                <Button
                  type="button"
                  variant={activeCount > 0 ? "pill" : "quiet"}
                  size={activeCount > 0 ? "sm" : "icon-sm"}
                  // With filters on, the button shows their name or count, so its own text names it.
                  aria-label={activeCount > 0 ? undefined : filterLabel}
                  data-active={activeCount > 0 ? "" : undefined}
                  onClick={() => ui.markOpenedByPointer()}
                  shape="pill"
                />
              }
            />
          }
        >
          <FunnelSimpleIcon weight={activeCount > 0 ? "duotone" : "regular"} aria-hidden />
          {activeCount > 0 ? <span className="sr-only">{filterLabel} </span> : null}
          {activeCount > 0 ? (
            <span
              className={cn(
                "max-w-44 truncate text-xs",
                activeLabel ? "font-medium" : "font-mono text-xs tabular-nums",
              )}
            >
              {activeLabel ?? intl.formatNumber(activeCount)}
            </span>
          ) : null}
        </TooltipTrigger>
        <TooltipContent side="bottom">
          <ViewToolbarTooltipBody label={filterLabel} shortcut={shortcutKey} />
        </TooltipContent>
      </Tooltip>
      <PopoverContent
        align="end"
        sideOffset={6}
        padding="0"
        spacing="0"
        animated={!ui.openedByShortcut}
      >
        <FilterMenuPanel
          ui={ui}
          categories={categories}
          selectedValues={selectedValues}
          onToggleValue={onToggleValue}
          quickFilters={quickFilters}
          shortcutKey={shortcutKey}
        />
      </PopoverContent>
    </Popover>
  );
}) as <TField extends string = string>(props: ViewToolbarFilterMenuProps<TField>) => ReactElement;

/** Another way in, at the end of the active filters. It opens the same menu. */
const AddFilterButton = observer(function AddFilterButton<TField extends string>(
  props: Omit<FilterMenuPanelProps<TField>, "ui" | "quickFilters" | "shortcutKey">,
) {
  const [ui] = useState(() => new ViewToolbarFilterMenuUiStore());
  useNarrowScreen(ui);
  return (
    <Popover open={ui.open} onOpenChange={(open) => ui.setOpen(open)}>
      <PopoverTrigger
        render={
          <Button type="button" variant="ghost" size="compact" shape="pill" weight="regular" />
        }
      >
        <PlusIcon data-icon="inline-start" aria-hidden />
        <FormattedMessage {...viewToolbarMessages.addFilter} />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} padding="0" spacing="0">
        <FilterMenuPanel ui={ui} {...props} />
      </PopoverContent>
    </Popover>
  );
}) as <TField extends string>(
  props: Omit<FilterMenuPanelProps<TField>, "ui" | "quickFilters" | "shortcutKey">,
) => ReactElement;

const CHIP_PART_CLASS =
  "relative touch-area h-5 rounded-full px-1.5 outline-none transition-colors duration-feedback ease-out-quint focus-visible:ring-2 focus-visible:ring-ring";
const CHIP_BUTTON_CLASS = cn(
  CHIP_PART_CLASS,
  "aria-expanded:bg-background [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background",
);

function FilterChip<TField extends string>({
  filter,
  category,
  selected,
  onToggleValue,
  onRemove,
}: {
  filter: ViewToolbarActiveFilter<TField>;
  /** Set when the filter can be changed from here. */
  category?: ViewToolbarFilterCategory<TField>;
  selected: readonly string[];
  onToggleValue?: (field: TField, value: string) => void;
  onRemove: (field: TField) => void;
}) {
  const intl = useIntl();
  const operator = category?.operator === "none" ? undefined : category?.operator;
  const operatorLabel =
    operator?.options.find((option) => option.value === operator.value)?.label ??
    intl.formatMessage(selected.length > 1 ? viewToolbarMessages.isAnyOf : viewToolbarMessages.is);
  const canChangeOperator = Boolean(operator?.onChange) && (operator?.options.length ?? 0) > 1;
  return (
    <span
      data-slot="view-toolbar-filter"
      className="inline-flex h-7 max-w-full min-w-0 items-center rounded-full border border-primary-border bg-primary-muted ps-1 pe-px text-xs text-primary sm:max-w-96"
    >
      <span className="shrink-0 px-1.5">{filter.fieldLabel}</span>
      {category && category.operator !== "none" ? (
        canChangeOperator && operator ? (
          <Popover>
            <PopoverTrigger
              render={
                <button
                  type="button"
                  className={cn(CHIP_BUTTON_CLASS, "shrink-0 text-foreground")}
                  aria-label={intl.formatMessage(viewToolbarMessages.changeMatch, {
                    field: filter.fieldLabel,
                    match: operatorLabel,
                  })}
                />
              }
            >
              {operatorLabel}
            </PopoverTrigger>
            <PopoverContent align="start" sideOffset={6} width="auto" padding="0" spacing="0">
              <div role="menu" className="flex min-w-40 flex-col p-1.5" onKeyDown={moveFocus}>
                {operator.options.map((option) => (
                  <OptionRow
                    key={option.value}
                    option={option}
                    checked={option.value === operator.value}
                    one
                    onToggle={() => operator.onChange?.(option.value)}
                  />
                ))}
              </div>
            </PopoverContent>
          </Popover>
        ) : (
          <span className="shrink-0 px-1 text-foreground">{operatorLabel}</span>
        )
      ) : null}
      {filter.valueIcon ? (
        // Outside the button, so the initials of an avatar are not read as part of its text.
        <span className={cn("shrink-0", category?.operator !== "none" && "ps-0.5")}>
          {filter.valueIcon}
        </span>
      ) : null}
      {category && onToggleValue ? (
        <Popover
          onOpenChange={(open) => {
            if (open) category.onOpen?.();
          }}
        >
          <PopoverTrigger
            render={
              <button
                type="button"
                className={cn(CHIP_BUTTON_CLASS, "min-w-0 truncate font-medium")}
                aria-label={intl.formatMessage(viewToolbarMessages.changeFilter, {
                  field: filter.fieldLabel,
                  value: filter.valueLabel,
                })}
              />
            }
          >
            {filter.valueLabel}
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={6} width="sm" padding="0" spacing="0">
            <div className="p-1.5">
              <OptionList
                category={category}
                selected={selected}
                onToggle={(value) => onToggleValue(filter.field, value)}
              />
            </div>
          </PopoverContent>
        </Popover>
      ) : (
        <span className="min-w-0 truncate px-1.5 font-medium">{filter.valueLabel}</span>
      )}
      <button
        type="button"
        aria-label={intl.formatMessage(viewToolbarMessages.removeFilter, {
          field: filter.fieldLabel,
        })}
        data-slot="view-toolbar-filter-remove"
        onClick={() => onRemove(filter.field)}
        className="relative inline-flex size-6 shrink-0 items-center justify-center rounded-full transition-colors duration-feedback ease-out-quint outline-none pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-2.5 focus-visible:ring-2 focus-visible:ring-ring [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background"
      >
        <XIcon className="size-3.5" aria-hidden />
      </button>
    </span>
  );
}

/** Whether an item has to match all of the filters or any of them. */
export type ViewToolbarFilterMatch = {
  value: "all" | "any";
  onChange: (value: "all" | "any") => void;
};

/** Before the filters it is about. */
function FilterMatchButton({ match }: { match: ViewToolbarFilterMatch }) {
  const intl = useIntl();
  const [open, setOpen] = useState(false);
  const labels = {
    all: intl.formatMessage(viewToolbarMessages.matchAllFilters),
    any: intl.formatMessage(viewToolbarMessages.matchAnyFilter),
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        render={
          <Button
            type="button"
            variant="ghost"
            size="compact"
            shape="pill"
            weight="regular"
            aria-label={intl.formatMessage(viewToolbarMessages.changeFilterMatch, {
              match: labels[match.value],
            })}
          />
        }
      >
        {labels[match.value]}
        <CaretDownIcon data-icon="inline-end" aria-hidden />
      </PopoverTrigger>
      <PopoverContent align="start" sideOffset={6} width="auto" padding="0" spacing="0">
        <div role="menu" className="flex min-w-40 flex-col p-1.5" onKeyDown={moveFocus}>
          {(["all", "any"] as const).map((value) => (
            <OptionRow
              key={value}
              option={{ value, label: labels[value] }}
              checked={value === match.value}
              one
              onToggle={() => {
                match.onChange(value);
                setOpen(false);
              }}
            />
          ))}
        </div>
      </PopoverContent>
    </Popover>
  );
}

export type ViewToolbarActiveFiltersProps<TField extends string = string> = {
  filters: readonly ViewToolbarActiveFilter<TField>[];
  onRemove: (field: TField) => void;
  onClearAll: () => void;
  /** The Filter menu's `buttonRef`: it gets focus when the last filter goes, and this row with it. */
  filterButtonRef?: RefObject<HTMLButtonElement | null>;
  /**
   * The menu's fields, values and handler. With them each filter can be changed in place, and
   * another added, without going back to the menu.
   */
  categories?: readonly ViewToolbarFilterCategory<TField>[];
  selectedValues?: SelectedValues<TField>;
  onToggleValue?: (field: TField, value: string) => void;
  /** Lets people choose between all and any of the filters. Shown once there are two. */
  match?: ViewToolbarFilterMatch | null;
  /** At the end of the row, before Clear. Use it for the number of results. */
  trailing?: ReactNode;
  /** The shortcut that clears the filters, such as `"alt+shift+F"`, shown while Ctrl or Cmd is held. */
  clearKeys?: string;
  /** Match the `ViewToolbar` above. */
  variant?: ViewToolbarVariant;
};

/**
 * The filters that are on, in a row between `ViewToolbar` and the list. It is gone when there are
 * none.
 */
export function ViewToolbarActiveFilters<TField extends string = string>({
  filters,
  onRemove,
  onClearAll,
  filterButtonRef,
  categories,
  selectedValues,
  onToggleValue,
  match,
  trailing,
  clearKeys,
  variant = "bar",
}: ViewToolbarActiveFiltersProps<TField>) {
  const intl = useIntl();
  const chipsRef = useRef<HTMLDivElement>(null);
  const focusAfterRemoval = useFocusAfterRemoval({
    listRef: chipsRef,
    buttonSelector: "[data-slot=view-toolbar-filter-remove]",
    count: filters.length,
    fallback: filterButtonRef,
  });
  if (filters.length === 0) return null;
  const selection: SelectedValues<TField> = selectedValues ?? ({} as SelectedValues<TField>);

  return (
    <div
      data-slot="view-toolbar-active-filters"
      className={cn(
        "flex items-start justify-between gap-3 border-b border-border bg-muted-faint py-1.5",
        variant === "bar" ? "px-4" : "px-2",
      )}
    >
      {/* Lines lie far enough apart on touch screens for the buttons' touch areas not to overlap. */}
      <div
        ref={chipsRef}
        className="flex min-w-0 flex-wrap items-center gap-1.5 pointer-coarse:gap-y-4"
      >
        {match && filters.length > 1 ? <FilterMatchButton match={match} /> : null}
        {filters.map((filter, index) => (
          <FilterChip
            key={filter.id}
            filter={filter}
            category={categories?.find((category) => category.id === filter.field)}
            selected={selection[filter.field] ?? []}
            onToggleValue={onToggleValue}
            onRemove={(field) => {
              focusAfterRemoval(index);
              onRemove(field);
            }}
          />
        ))}
        {categories && onToggleValue ? (
          <AddFilterButton
            categories={categories}
            selectedValues={selection}
            onToggleValue={onToggleValue}
          />
        ) : null}
      </div>
      <div className="flex min-h-7 shrink-0 items-center gap-2 text-xs">
        {trailing}
        <Button
          type="button"
          variant="ghost"
          size="compact"
          weight="regular"
          onClick={() => {
            focusAfterRemoval(0);
            onClearAll();
          }}
        >
          {intl.formatMessage(viewToolbarMessages.clearFilters)}
          {clearKeys ? <ShortcutHint keys={clearKeys} placement="below" /> : null}
        </Button>
      </div>
    </div>
  );
}
