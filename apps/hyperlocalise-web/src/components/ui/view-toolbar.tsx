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
import { observer } from "mobx-react-lite";
import { useEffect, useState, type ReactNode } from "react";
import {
  ArrowLeftIcon,
  ArrowsDownUpIcon,
  BookmarkSimpleIcon,
  CaretRightIcon,
  CheckIcon,
  FunnelSimpleIcon,
  MagnifyingGlassIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  XIcon,
} from "@phosphor-icons/react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Shortcut } from "@/components/ui/shortcuts/shortcut";
import { SHORTCUT_PRIORITY } from "@/components/ui/shortcuts/shortcut-store";
import { shortcutsMessages } from "@/components/ui/shortcuts/shortcuts.messages";
import { useShortcutGroup } from "@/components/ui/shortcuts/use-shortcut-group";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { viewToolbarMessages } from "./view-toolbar.messages";
import { ViewToolbarFilterMenuUiStore, ViewToolbarViewsUiStore } from "./view-toolbar-ui-store";

/* -------------------------------------------------------------------------- */
/*                                    Types                                   */
/* -------------------------------------------------------------------------- */

export type ViewToolbarViewItem = {
  id: string;
  label: string;
  kind: "system" | "saved";
  icon?: ReactNode;
  /** Saved views only. Set false to hide rename for this view while `onRenameSavedView` is set. */
  canRename?: boolean;
  /** Saved views only. Set false to hide delete for this view while `onDeleteSavedView` is set. */
  canDelete?: boolean;
};

export type ViewToolbarFilterOption = {
  value: string;
  label: string;
  icon?: ReactNode;
  badge?: string;
};

export type ViewToolbarFilterCategory<TField extends string = string> = {
  id: TField;
  label: string;
  icon?: ReactNode;
  options: readonly ViewToolbarFilterOption[];
  /** Options are still arriving; shown in place of "No matching options". */
  loading?: boolean;
  /** Called when the category's options are first shown, to load them lazily. */
  onOpen?: () => void;
};

export type ViewToolbarQuickFilter = {
  id: string;
  label: string;
  active: boolean;
  tone?: "primary" | "warning";
  icon?: ReactNode;
  onToggle: () => void;
};

export type ViewToolbarActiveFilter<TField extends string = string> = {
  id: string;
  field: TField;
  fieldLabel: string;
  valueLabel: string;
};

export type ViewToolbarLayoutOption<TLayout extends string = string> = {
  id: TLayout;
  label: string;
  icon?: ReactNode;
  /** One-line hint shown on hover. */
  description?: string;
};

export type ViewToolbarSelectOption<TValue extends string = string> = {
  value: TValue;
  label: string;
};

export type ViewToolbarToggleOption = {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onCheckedChange: (checked: boolean) => void;
};

/** An extra labelled select row in the display menu, beside grouping and ordering. */
export type ViewToolbarDisplaySelect = {
  id: string;
  label: string;
  options: readonly ViewToolbarSelectOption[];
  value: string;
  onChange: (value: string) => void;
};

/** A one-off command listed at the foot of the display menu (reset, undo, help). */
export type ViewToolbarDisplayAction = {
  id: string;
  label: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** Opens in a new tab instead of running `onSelect`. */
  href?: string;
  onSelect?: () => void;
};

export type ViewToolbarDisplayProperty<TProp extends string = string> = {
  id: TProp;
  label: string;
  visible: boolean;
  disabled?: boolean;
};

/** Icon-only toolbar triggers: round, 32px, with 18px glyphs. */
export const VIEW_TOOLBAR_TRIGGER_CLASS = "rounded-full [&_svg:not([class*='size-'])]:size-[18px]";

function ViewToolbarTooltipBody({
  label,
  shortcut,
}: {
  label: ReactNode;
  shortcut?: string | null;
}) {
  return (
    <>
      <span>{label}</span>
      {shortcut ? <Shortcut keys={shortcut} /> : null}
    </>
  );
}

/**
 * Icon-only button for a `ViewToolbar` control, with a tooltip naming it. Promotes to a Dew
 * pill while `active`.
 */
export function ViewToolbarIconButton({
  label,
  shortcut,
  active = false,
  children,
  ...props
}: WithoutStyling<Omit<React.ComponentProps<typeof Button>, "variant" | "size">> & {
  label: string;
  shortcut?: string | null;
  active?: boolean;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant={active ? "pill" : "quiet"}
            size="icon-sm"
            aria-label={label}
            data-active={active ? "" : undefined}
            {...withoutLayoutOverrides(props)}
            className={cn("touch-manipulation select-none", VIEW_TOOLBAR_TRIGGER_CLASS)}
          />
        }
      >
        {children}
      </TooltipTrigger>
      <TooltipContent side="bottom">
        <ViewToolbarTooltipBody label={label} shortcut={shortcut} />
      </TooltipContent>
    </Tooltip>
  );
}

/* -------------------------------------------------------------------------- */
/*                                 ViewToolbar                                */
/* -------------------------------------------------------------------------- */

/**
 * Where a toolbar sits. `bar` is a strip of its own, with a background and side padding, for a
 * toolbar that runs edge to edge. `page` sits straight on a padded page, so its controls line up
 * with the content below.
 */
export type ViewToolbarVariant = "bar" | "page";

/**
 * The bar above a list or an editor: which view is open, how to filter it and how it looks. Use
 * it for every screen with views or filters, rather than a header bar of your own.
 */
export function ViewToolbar({
  variant = "bar",
  divider = true,
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"header">> & {
  variant?: ViewToolbarVariant;
  /** The line below. Turn it off when what follows has a frame of its own. */
  divider?: boolean;
}) {
  return (
    <header
      {...withoutLayoutOverrides(props)}
      data-slot="view-toolbar"
      className={cn(
        "flex min-h-12 w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 py-2",
        divider && "border-b border-border",
        variant === "bar" && "bg-background px-4",
      )}
    >
      {children}
    </header>
  );
}

/* -------------------------------------------------------------------------- */
/*                              ViewToolbarViews                              */
/* -------------------------------------------------------------------------- */

export type ViewToolbarViewsProps = {
  views: readonly ViewToolbarViewItem[];
  selectedViewId: string;
  onSelectView: (viewId: string) => void;
  onSaveView?: (name: string) => void;
  onDeleteSavedView?: (viewId: string) => void;
  /** Double-clicking a saved view edits its name in place. */
  onRenameSavedView?: (viewId: string, name: string) => void;
  savePlaceholder?: string;
  maxSavedViewNameLength?: number;
};

/**
 * Editorial Quiet view strip: borderless system views that wash with Dew tint
 * (`bg-primary-muted text-primary`) when active, separated by a hairline divider
 * from distinct bordered saved-view pills.
 */
export const ViewToolbarViews = observer(function ViewToolbarViews({
  views,
  selectedViewId,
  onSelectView,
  onSaveView,
  onDeleteSavedView,
  onRenameSavedView,
  savePlaceholder,
  maxSavedViewNameLength = 60,
}: ViewToolbarViewsProps) {
  const intl = useIntl();
  // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
  // what render reads from it, so this MobX store's changes would never show.
  const [ui] = useState(() => new ViewToolbarViewsUiStore());

  function commitRename(view: ViewToolbarViewItem) {
    const name = ui.finishRename(view.label);
    if (name) {
      onRenameSavedView?.(view.id, name);
    }
  }

  function handleSaveSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!onSaveView) return;
    const name = ui.submitNewView();
    if (name) {
      onSaveView(name);
    }
  }

  const systemViews = views.filter((v) => v.kind === "system");
  const savedViews = views.filter((v) => v.kind === "saved");

  return (
    <div data-slot="view-toolbar-views" className="flex min-w-0 flex-wrap items-center gap-2">
      {systemViews.length > 0 ? (
        <div
          role="group"
          aria-label={intl.formatMessage(viewToolbarMessages.builtInViews)}
          className="flex min-w-0 flex-wrap items-center gap-0.5"
        >
          {systemViews.map((view) => {
            const active = view.id === selectedViewId;
            return (
              <Tooltip whenTruncated key={view.id}>
                <TooltipTrigger
                  render={
                    <button
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSelectView(view.id)}
                      className={cn(
                        "inline-flex h-7 max-w-48 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-[background-color,color,transform] duration-feedback ease-out-quint focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-safe:active:scale-[0.97]",
                        active
                          ? "bg-primary-muted text-primary"
                          : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                      )}
                    />
                  }
                >
                  {view.icon ? <span className="shrink-0">{view.icon}</span> : null}
                  <span className="truncate leading-5">{view.label}</span>
                </TooltipTrigger>
                <TooltipContent>{view.label}</TooltipContent>
              </Tooltip>
            );
          })}
        </div>
      ) : null}

      {systemViews.length > 0 && (savedViews.length > 0 || onSaveView) ? (
        <span className="h-3.5 w-px shrink-0 bg-border" aria-hidden />
      ) : null}

      {savedViews.length > 0 || onSaveView ? (
        <div
          role="group"
          aria-label={intl.formatMessage(viewToolbarMessages.savedViews)}
          className="flex min-w-0 flex-wrap items-center gap-1.5"
        >
          {savedViews.map((view) => {
            const active = view.id === selectedViewId;
            const canDelete = Boolean(onDeleteSavedView) && view.canDelete !== false;
            const canRename = Boolean(onRenameSavedView) && view.canRename !== false;
            if (ui.renamingViewId === view.id) {
              return (
                <input
                  key={view.id}
                  type="text"
                  value={ui.renameDraft}
                  maxLength={maxSavedViewNameLength}
                  aria-label={intl.formatMessage(viewToolbarMessages.renameSavedView, {
                    name: view.label,
                  })}
                  autoFocus
                  onChange={(event) => ui.setRenameDraft(event.target.value)}
                  onBlur={() => commitRename(view)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      commitRename(view);
                    } else if (event.key === "Escape") {
                      event.preventDefault();
                      ui.cancelRename();
                    }
                  }}
                  className="h-7 w-40 rounded-full border border-primary-border bg-card px-2.5 text-xs font-medium text-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                />
              );
            }
            return (
              <span
                key={view.id}
                className={cn(
                  "group/saved inline-flex h-7 max-w-48 items-center rounded-full border text-xs font-medium transition-[background-color,border-color,color] duration-feedback ease-out-quint",
                  active
                    ? "border-primary-border bg-primary-muted text-primary"
                    : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted",
                )}
              >
                <Tooltip whenTruncated>
                  <TooltipTrigger
                    render={
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSelectView(view.id)}
                        onDoubleClick={
                          canRename ? () => ui.startRename(view.id, view.label) : undefined
                        }
                        onKeyDown={
                          canRename
                            ? (event) => {
                                if (event.key === "F2") {
                                  event.preventDefault();
                                  ui.startRename(view.id, view.label);
                                }
                              }
                            : undefined
                        }
                        className={cn(
                          "inline-flex h-full min-w-0 items-center gap-1.5 rounded-full ps-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          canDelete ? "pe-1" : "pe-2.5",
                        )}
                      />
                    }
                  >
                    <span className="shrink-0 text-primary">
                      {view.icon ?? (
                        <BookmarkSimpleIcon className="size-3.5" weight="duotone" aria-hidden />
                      )}
                    </span>
                    <span className="truncate leading-5">{view.label}</span>
                  </TooltipTrigger>
                  <TooltipContent>{view.label}</TooltipContent>
                </Tooltip>
                {onDeleteSavedView && canDelete ? (
                  <button
                    type="button"
                    aria-label={intl.formatMessage(viewToolbarMessages.deleteSavedView, {
                      name: view.label,
                    })}
                    onClick={() => onDeleteSavedView(view.id)}
                    className="me-1 inline-flex size-4 shrink-0 items-center justify-center rounded-full text-subtle-foreground transition-colors duration-feedback ease-out-quint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background/70 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
                  >
                    <XIcon className="size-2.5" aria-hidden />
                  </button>
                ) : null}
              </span>
            );
          })}

          {onSaveView ? (
            <Popover open={ui.saveOpen} onOpenChange={(open) => ui.setSaveOpen(open)}>
              <PopoverTrigger
                render={
                  <Button
                    type="button"
                    variant="quiet"
                    size="icon-compact"
                    aria-label={intl.formatMessage(viewToolbarMessages.saveCurrentView)}
                    className="rounded-full"
                  />
                }
              >
                <PlusIcon aria-hidden />
              </PopoverTrigger>
              <PopoverContent
                align="start"
                sideOffset={6}
                width="sm"
                padding="1.5u"
                spacing="1.25u"
              >
                <div className="text-xs font-semibold text-foreground">
                  {intl.formatMessage(viewToolbarMessages.saveCustomViewTitle)}
                </div>
                <form onSubmit={handleSaveSubmit} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={ui.newViewName}
                    aria-label={intl.formatMessage(viewToolbarMessages.viewNamePlaceholder)}
                    maxLength={maxSavedViewNameLength}
                    onChange={(event) => ui.setNewViewName(event.target.value)}
                    placeholder={
                      savePlaceholder ?? intl.formatMessage(viewToolbarMessages.viewNamePlaceholder)
                    }
                    autoFocus
                    className="h-7 min-w-0 flex-1 rounded-lg border border-input bg-background px-2 text-xs text-foreground placeholder:text-subtle-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                  <Button type="submit" size="xs" disabled={!ui.canSubmitNewView}>
                    {intl.formatMessage(viewToolbarMessages.save)}
                  </Button>
                </form>
              </PopoverContent>
            </Popover>
          ) : null}
        </div>
      ) : null}
    </div>
  );
});

/* -------------------------------------------------------------------------- */
/*                            ViewToolbarControls                             */
/* -------------------------------------------------------------------------- */

export function ViewToolbarControls({
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"div">>) {
  return (
    <div
      {...withoutLayoutOverrides(props)}
      data-slot="view-toolbar-controls"
      className="flex shrink-0 flex-wrap items-center gap-1"
    >
      {children}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/*                           ViewToolbarFilterMenu                            */
/* -------------------------------------------------------------------------- */

export type ViewToolbarFilterMenuProps<TField extends string = string> = {
  categories: readonly ViewToolbarFilterCategory<TField>[];
  selectedValues: Readonly<Partial<Record<TField, readonly string[]>>>;
  onToggleValue: (field: TField, value: string) => void;
  quickFilters?: readonly ViewToolbarQuickFilter[];
  activeCount: number;
  /** Shown in the active pill instead of the count, for menus whose filter has one name. */
  activeLabel?: string;
  shortcutKey?: string | null;
  ariaLabel?: string;
};

/**
 * Progressive-disclosure filter pill + frosted glass popover.
 * Renders optional 1-click Quick Filter chips above a cascading category list.
 * Uses a side flyout on desktop (`sm:`) and falls back to inline drill-in on narrow viewports.
 */
function ViewToolbarFilterMenuImpl<TField extends string = string>({
  categories,
  selectedValues,
  onToggleValue,
  quickFilters,
  activeCount,
  activeLabel,
  shortcutKey = "f",
  ariaLabel,
}: ViewToolbarFilterMenuProps<TField>) {
  const intl = useIntl();
  const [ui] = useState(() => new ViewToolbarFilterMenuUiStore());
  const filterLabel = ariaLabel ?? intl.formatMessage(viewToolbarMessages.filterAriaLabel);
  const { open, openedByShortcut, activeCategory, optionQuery, isNarrow } = ui;

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const sync = () => ui.setNarrow(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, [ui]);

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

  const activeCategoryDef = categories.find((cat) => cat.id === activeCategory);

  const filteredOptions = (activeCategoryDef?.options ?? []).filter((opt) =>
    opt.label.toLowerCase().includes(optionQuery.trim().toLowerCase()),
  );

  function renderOptionList(cat: ViewToolbarFilterCategory<TField>) {
    const selectedForField = selectedValues[cat.id] ?? [];
    return (
      <>
        <div className="flex items-center gap-1.5 border-b border-border px-2 pb-1.5 pt-1">
          <MagnifyingGlassIcon className="size-3.5 shrink-0 text-subtle-foreground" aria-hidden />
          <input
            type="text"
            aria-label={intl.formatMessage(viewToolbarMessages.filterOptionsPlaceholder, {
              field: cat.label.toLowerCase(),
            })}
            value={optionQuery}
            onChange={(event) => ui.setOptionQuery(event.target.value)}
            placeholder={intl.formatMessage(viewToolbarMessages.filterOptionsPlaceholder, {
              field: cat.label.toLowerCase(),
            })}
            className="min-w-0 flex-1 bg-transparent text-xs text-foreground placeholder:text-subtle-foreground outline-none"
          />
        </div>
        <ScrollArea maxHeight="medium" overscroll="contain">
          {filteredOptions.length > 0 ? (
            <div role="menu" aria-label={cat.label} className="flex flex-col gap-0.5 pt-1">
              {filteredOptions.map((opt) => {
                const checked = selectedForField.includes(opt.value);
                return (
                  <Tooltip whenTruncated key={opt.value}>
                    <TooltipTrigger
                      render={
                        <button
                          type="button"
                          role="menuitemcheckbox"
                          aria-checked={checked}
                          onClick={() => onToggleValue(cat.id, opt.value)}
                          className={cn(
                            "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-start text-xs transition-colors duration-feedback ease-out-quint [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent",
                            checked && "bg-primary-muted/70 font-medium text-primary",
                          )}
                        />
                      }
                    >
                      <span
                        className={cn(
                          "flex size-3.5 shrink-0 items-center justify-center rounded-sm border transition-colors duration-feedback",
                          checked
                            ? "border-primary-solid bg-primary-solid text-primary-foreground"
                            : "border-border bg-background",
                        )}
                      >
                        {checked ? (
                          <CheckIcon className="size-2.5" weight="bold" aria-hidden />
                        ) : null}
                      </span>
                      {opt.icon ? <span className="shrink-0">{opt.icon}</span> : null}
                      <span className="min-w-0 flex-1 truncate">{opt.label}</span>
                      {opt.badge ? (
                        <span className="shrink-0 rounded-full border border-primary-border/60 bg-primary-muted px-1.5 py-0.5 text-2xs font-medium whitespace-nowrap text-primary">
                          {opt.badge}
                        </span>
                      ) : null}
                    </TooltipTrigger>
                    <TooltipContent>{opt.label}</TooltipContent>
                  </Tooltip>
                );
              })}
            </div>
          ) : null}
          {cat.loading ? (
            <div aria-busy="true" className="px-2 py-4 text-center text-xs text-subtle-foreground">
              {intl.formatMessage(viewToolbarMessages.loadingOptions)}
            </div>
          ) : filteredOptions.length === 0 ? (
            <div className="px-2 py-4 text-center text-xs text-subtle-foreground">
              {intl.formatMessage(viewToolbarMessages.noMatchingOptions)}
            </div>
          ) : null}
        </ScrollArea>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={(nextOpen) => ui.setOpen(nextOpen)}>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant={activeCount > 0 ? "pill" : "quiet"}
                  size={activeCount > 0 ? "sm" : "icon-sm"}
                  // With filters on, the button shows their name or count, so its own text names it.
                  aria-label={activeCount > 0 ? undefined : filterLabel}
                  data-active={activeCount > 0 ? "" : undefined}
                  onClick={() => ui.markOpenedByPointer()}
                  className={cn(VIEW_TOOLBAR_TRIGGER_CLASS, activeCount > 0 && "gap-1.5 px-2.5")}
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
                activeLabel ? "font-medium" : "font-mono text-2xs tabular-nums",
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
        animated={!openedByShortcut}
      >
        {/* The flyout is placed from this box, which is as large as the popover. */}
        <div className="relative flex flex-col gap-2 p-2.5">
          {/* Desktop cascading flyout to the inline-start side (logical end-full mirrors cleanly in RTL) */}
          {!isNarrow && activeCategoryDef ? (
            <div
              role="group"
              aria-label={activeCategoryDef.label}
              className="absolute top-14 end-full me-2 z-10 w-60 origin-top-right rtl:origin-top-left rounded-2xl bg-popover p-1.5 text-popover-foreground shadow-floating ring-1 ring-border transition-[opacity,transform] duration-enter ease-out-quint starting:opacity-0 motion-safe:starting:scale-95 motion-reduce:transition-[opacity]"
            >
              {renderOptionList(activeCategoryDef)}
            </div>
          ) : null}

          {/* Narrow-screen inline drill-in fallback so flyout never clips off-screen */}
          {isNarrow && activeCategoryDef ? (
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => ui.leaveCategory()}
                aria-label={intl.formatMessage(viewToolbarMessages.backToCategories)}
                className="inline-flex items-center gap-1.5 self-start rounded-lg px-1.5 py-1 text-xs font-medium text-foreground transition-colors duration-feedback ease-out-quint [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted"
              >
                <ArrowLeftIcon
                  className="size-3.5 text-muted-foreground rtl:rotate-180"
                  aria-hidden
                />
                <span>{activeCategoryDef.label}</span>
              </button>
              {renderOptionList(activeCategoryDef)}
            </div>
          ) : (
            <>
              {quickFilters && quickFilters.length > 0 ? (
                <>
                  <div className="flex flex-col gap-1.5">
                    <div className="px-1 text-2xs font-medium text-muted-foreground">
                      {intl.formatMessage(viewToolbarMessages.quickFilters)}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {quickFilters.map((qf) => (
                        <button
                          key={qf.id}
                          type="button"
                          aria-pressed={qf.active}
                          onClick={qf.onToggle}
                          className={cn(
                            "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-colors duration-feedback ease-out-quint",
                            qf.active
                              ? qf.tone === "warning"
                                ? "border-warning-border bg-warning-muted text-warning"
                                : "border-primary-border bg-primary-muted text-primary"
                              : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                          )}
                        >
                          {qf.icon ? <span className="shrink-0">{qf.icon}</span> : null}
                          <span className="truncate">{qf.label}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="h-px bg-border" />
                </>
              ) : null}

              <div className="flex flex-col gap-0.5" role="menu">
                {categories.map((cat) => {
                  const count = selectedValues[cat.id]?.length ?? 0;
                  const focused = activeCategory === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      role="menuitem"
                      aria-haspopup="menu"
                      aria-expanded={focused}
                      onMouseEnter={() => {
                        if (!isNarrow) {
                          cat.onOpen?.();
                        }
                        ui.hoverCategory(cat.id);
                      }}
                      onClick={() => {
                        cat.onOpen?.();
                        ui.focusCategory(cat.id);
                      }}
                      className={cn(
                        "flex w-full items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs text-foreground transition-colors duration-feedback ease-out-quint [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent",
                        focused && "bg-accent",
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        {cat.icon ? (
                          <span
                            className={cn(
                              "shrink-0",
                              count > 0 || focused ? "text-primary" : "text-muted-foreground",
                            )}
                          >
                            {cat.icon}
                          </span>
                        ) : null}
                        <span className="truncate">{cat.label}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1">
                        {count > 0 ? (
                          <span className="rounded-full bg-primary-muted px-1.5 font-mono text-2xs font-medium tabular-nums text-primary">
                            {intl.formatNumber(count)}
                          </span>
                        ) : null}
                        <CaretRightIcon
                          className="size-3 text-subtle-foreground rtl:rotate-180"
                          aria-hidden
                        />
                      </span>
                    </button>
                  );
                })}
                {categories.length === 0 ? (
                  <div className="px-2 py-4 text-center text-xs text-subtle-foreground">
                    {intl.formatMessage(viewToolbarMessages.noMatchingOptions)}
                  </div>
                ) : null}
              </div>
            </>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
}

/**
 * Progressive-disclosure filter pill + frosted glass popover. UI state lives in a MobX
 * {@link ViewToolbarFilterMenuUiStore} per instance.
 */
export const ViewToolbarFilterMenu = observer(
  ViewToolbarFilterMenuImpl,
) as typeof ViewToolbarFilterMenuImpl;

/* -------------------------------------------------------------------------- */
/*                           ViewToolbarDisplayMenu                           */
/* -------------------------------------------------------------------------- */

export type ViewToolbarDisplayMenuProps<
  TLayout extends string = string,
  TGroup extends string = string,
  TOrder extends string = string,
  TProp extends string = string,
> = {
  layouts?: readonly ViewToolbarLayoutOption<TLayout>[];
  layout?: TLayout;
  onLayoutChange?: (layout: TLayout) => void;
  groupOptions?: readonly ViewToolbarSelectOption<TGroup>[];
  groupBy?: TGroup;
  onGroupByChange?: (group: TGroup) => void;
  orderOptions?: readonly ViewToolbarSelectOption<TOrder>[];
  orderBy?: TOrder;
  onOrderByChange?: (order: TOrder) => void;
  orderDirection?: "asc" | "desc";
  onOrderDirectionToggle?: () => void;
  toggles?: readonly ViewToolbarToggleOption[];
  properties?: readonly ViewToolbarDisplayProperty<TProp>[];
  onToggleProperty?: (propertyId: TProp) => void;
  /** Heading over the property pills; "Display properties" by default. */
  propertiesLabel?: string;
  selects?: readonly ViewToolbarDisplaySelect[];
  actions?: readonly ViewToolbarDisplayAction[];
  /** Promotes the trigger to a Dew pill, for a display state that changes what is listed. */
  active?: boolean;
  /** Extra attributes for the trigger, such as an onboarding anchor. */
  triggerProps?: Record<`data-${string}`, string>;
  ariaLabel?: string;
};

/**
 * Progressive-disclosure display options pill + frosted glass popover.
 * Composes layout switcher, grouping, ordering, boolean switches, and wrapping Dew property pills.
 */
export function ViewToolbarDisplayMenu<
  TLayout extends string = string,
  TGroup extends string = string,
  TOrder extends string = string,
  TProp extends string = string,
>({
  layouts,
  layout,
  onLayoutChange,
  groupOptions,
  groupBy,
  onGroupByChange,
  orderOptions,
  orderBy,
  onOrderByChange,
  orderDirection,
  onOrderDirectionToggle,
  toggles,
  properties,
  onToggleProperty,
  propertiesLabel,
  selects,
  actions,
  active = false,
  triggerProps,
  ariaLabel,
}: ViewToolbarDisplayMenuProps<TLayout, TGroup, TOrder, TProp>) {
  const intl = useIntl();
  const displayLabel = ariaLabel ?? intl.formatMessage(viewToolbarMessages.displayAriaLabel);

  return (
    <Popover>
      <Tooltip>
        <TooltipTrigger
          render={
            <PopoverTrigger
              render={
                <Button
                  type="button"
                  variant={active ? "pill" : "quiet"}
                  size="icon-sm"
                  aria-label={displayLabel}
                  data-active={active ? "" : undefined}
                  className={VIEW_TOOLBAR_TRIGGER_CLASS}
                  {...triggerProps}
                />
              }
            />
          }
        >
          <SlidersHorizontalIcon weight="duotone" aria-hidden />
        </TooltipTrigger>
        <TooltipContent side="bottom">{displayLabel}</TooltipContent>
      </Tooltip>
      <PopoverContent align="end" sideOffset={6} width="lg" overflow="hidden">
        <ScrollArea overscroll="contain">
          <div className="flex flex-col gap-3 p-3.5">
            {layouts && layouts.length > 0 && onLayoutChange ? (
              <div className="flex flex-col gap-1.5">
                <div className="text-2xs font-medium text-muted-foreground">
                  {intl.formatMessage(viewToolbarMessages.layoutLabel)}
                </div>
                <div
                  role="radiogroup"
                  aria-label={intl.formatMessage(viewToolbarMessages.layoutLabel)}
                  className="grid grid-cols-2 gap-1 rounded-xl bg-muted/80 p-1"
                >
                  {layouts.map((opt) => {
                    const active = layout === opt.id;
                    return (
                      <Tooltip key={opt.id}>
                        <TooltipTrigger
                          render={
                            <button
                              type="button"
                              role="radio"
                              aria-checked={active}
                              onClick={() => onLayoutChange(opt.id)}
                              className={cn(
                                "flex h-7 min-w-0 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-[background-color,color] duration-feedback ease-out-quint",
                                active
                                  ? "bg-card text-foreground shadow-resting"
                                  : "text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                              )}
                            />
                          }
                        >
                          {opt.icon ? (
                            <span className={cn("shrink-0", active && "text-primary")}>
                              {opt.icon}
                            </span>
                          ) : null}
                          <span className="truncate">{opt.label}</span>
                        </TooltipTrigger>
                        <TooltipContent>{opt.description ?? opt.label}</TooltipContent>
                      </Tooltip>
                    );
                  })}
                </div>
              </div>
            ) : null}

            {(groupOptions && onGroupByChange) || (orderOptions && onOrderByChange) ? (
              <div className="flex flex-col gap-2">
                {groupOptions && onGroupByChange ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      {intl.formatMessage(viewToolbarMessages.groupingLabel)}
                    </span>
                    <select
                      aria-label={intl.formatMessage(viewToolbarMessages.groupingLabel)}
                      value={groupBy}
                      onChange={(event) => onGroupByChange(event.target.value as TGroup)}
                      className="h-7 w-34 max-w-[55%] rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {groupOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ) : null}

                {orderOptions && onOrderByChange ? (
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">
                      {intl.formatMessage(viewToolbarMessages.orderingLabel)}
                    </span>
                    <div className="flex max-w-[65%] items-center gap-1">
                      {onOrderDirectionToggle ? (
                        <Button
                          type="button"
                          variant="quiet"
                          size="icon-xs"
                          aria-label={intl.formatMessage(viewToolbarMessages.flipOrderDirection)}
                          aria-pressed={orderDirection === "desc"}
                          onClick={onOrderDirectionToggle}
                        >
                          <ArrowsDownUpIcon aria-hidden />
                        </Button>
                      ) : null}
                      <select
                        aria-label={intl.formatMessage(viewToolbarMessages.orderingLabel)}
                        value={orderBy}
                        onChange={(event) => onOrderByChange(event.target.value as TOrder)}
                        className="h-7 w-34 min-w-0 rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        {orderOptions.map((opt) => (
                          <option key={opt.value} value={opt.value}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}

            {selects && selects.length > 0 ? (
              <div className="flex flex-col gap-2">
                {selects.map((select) => (
                  <div key={select.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{select.label}</span>
                    <select
                      aria-label={select.label}
                      value={select.value}
                      onChange={(event) => select.onChange(event.target.value)}
                      className="h-7 w-34 max-w-[55%] rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {select.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            ) : null}

            {toggles && toggles.length > 0 ? (
              <div className="flex flex-col gap-2 border-t border-border pt-2.5">
                {toggles.map((toggle) => (
                  <label
                    key={toggle.id}
                    className="flex cursor-pointer items-center justify-between gap-3 text-xs"
                  >
                    <span className="min-w-0 text-muted-foreground">{toggle.label}</span>
                    <Switch
                      size="sm"
                      checked={toggle.checked}
                      disabled={toggle.disabled}
                      onCheckedChange={toggle.onCheckedChange}
                    />
                  </label>
                ))}
              </div>
            ) : null}

            {properties && properties.length > 0 && onToggleProperty ? (
              <div className="flex flex-col gap-1.5 border-t border-border pt-2.5">
                <div className="text-2xs font-medium text-muted-foreground">
                  {propertiesLabel ??
                    intl.formatMessage(viewToolbarMessages.displayPropertiesLabel)}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {properties.map((prop) => (
                    <button
                      key={prop.id}
                      type="button"
                      aria-pressed={prop.visible}
                      disabled={prop.disabled}
                      onClick={() => onToggleProperty(prop.id)}
                      className={cn(
                        "rounded-full border disabled:cursor-not-allowed disabled:opacity-60 px-2.5 py-0.5 text-xs font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-feedback ease-out-quint motion-safe:active:scale-[0.97]",
                        prop.visible
                          ? "border-primary-border bg-primary-muted text-primary"
                          : "border-border bg-background text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
                      )}
                    >
                      {prop.label}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
            {actions && actions.length > 0 ? (
              <div className="-mx-1.5 flex flex-col gap-0.5 border-t border-border pt-1.5">
                {actions.map((action) => {
                  const className =
                    "flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-start text-xs text-foreground transition-colors duration-feedback ease-out-quint disabled:pointer-events-none disabled:opacity-50 [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent [&_svg]:size-3.5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";
                  return action.href ? (
                    <a
                      key={action.id}
                      href={action.href}
                      target="_blank"
                      rel="noreferrer"
                      className={className}
                    >
                      {action.icon}
                      <span className="truncate">{action.label}</span>
                    </a>
                  ) : (
                    <button
                      key={action.id}
                      type="button"
                      disabled={action.disabled}
                      onClick={action.onSelect}
                      className={className}
                    >
                      {action.icon}
                      <span className="truncate">{action.label}</span>
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>
        </ScrollArea>
      </PopoverContent>
    </Popover>
  );
}

/* -------------------------------------------------------------------------- */
/*                          ViewToolbarActiveFilters                          */
/* -------------------------------------------------------------------------- */

export type ViewToolbarActiveFiltersProps<TField extends string = string> = {
  filters: readonly ViewToolbarActiveFilter<TField>[];
  onRemove: (field: TField) => void;
  onClearAll: () => void;
  trailing?: ReactNode;
  /** Match the `ViewToolbar` above. */
  variant?: ViewToolbarVariant;
};

/**
 * Slim secondary filter chip bar rendered below `ViewToolbar` whenever filters are active.
 */
export function ViewToolbarActiveFilters<TField extends string = string>({
  filters,
  onRemove,
  onClearAll,
  trailing,
  variant = "bar",
}: ViewToolbarActiveFiltersProps<TField>) {
  const intl = useIntl();
  if (filters.length === 0) return null;

  return (
    <div
      data-slot="view-toolbar-active-filters"
      className={cn(
        "flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted-faint py-1.5",
        variant === "bar" && "px-4",
      )}
    >
      <div className="flex min-w-0 flex-wrap items-center gap-1.5">
        {filters.map((filter) => (
          <Tooltip whenTruncated key={filter.id}>
            <TooltipTrigger
              render={
                <span className="inline-flex max-w-72 items-center gap-1 rounded-full bg-primary-muted ps-2.5 pe-1 py-0.5 text-xs text-primary" />
              }
            >
              <span className="max-w-28 shrink-0 truncate leading-5">{filter.fieldLabel}</span>
              <span className="min-w-0 truncate leading-5 font-medium">{filter.valueLabel}</span>
              <button
                type="button"
                aria-label={intl.formatMessage(viewToolbarMessages.removeFilter, {
                  field: filter.fieldLabel,
                })}
                onClick={() => onRemove(filter.field)}
                className="inline-flex size-4 shrink-0 items-center justify-center rounded-full transition-colors duration-feedback ease-out-quint [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background/60"
              >
                <XIcon className="size-3" aria-hidden />
              </button>
            </TooltipTrigger>
            <TooltipContent>{`${filter.fieldLabel}: ${filter.valueLabel}`}</TooltipContent>
          </Tooltip>
        ))}
        <button
          type="button"
          onClick={onClearAll}
          className="ms-1 text-xs text-muted-foreground transition-colors duration-feedback ease-out-quint [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
        >
          {intl.formatMessage(viewToolbarMessages.clearFilters)}
        </button>
      </div>
      {trailing ? <div className="flex shrink-0 items-center gap-1.5">{trailing}</div> : null}
    </div>
  );
}
