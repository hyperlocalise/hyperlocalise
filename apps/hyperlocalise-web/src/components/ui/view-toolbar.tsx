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
  ArrowsDownUpIcon,
  ArrowsClockwiseIcon,
  BookmarkIcon,
  DotsThreeIcon,
  MinusIcon,
  PencilSimpleIcon,
  PlusIcon,
  SlidersHorizontalIcon,
  TrashIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { isComposing } from "@ui-sdk/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import { ButtonGroup } from "@/components/ui/button-group";
import { withoutLayoutOverrides, type WithoutStyling } from "@/components/ui/layout/tokens";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Switch } from "@/components/ui/switch";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { Text } from "@/components/ui/typography";
import { VisuallyHidden } from "@/components/ui/visually-hidden";
import { cn } from "@/lib/primitives/cn";

import { viewToolbarMessages } from "./view-toolbar.messages";
import { ViewToolbarTooltipBody } from "./view-toolbar-trigger";
import { ViewToolbarViewsUiStore } from "./view-toolbar-ui-store";

export {
  ViewToolbarActiveFilters,
  ViewToolbarFilterMenu,
  type ViewToolbarActiveFiltersProps,
  type ViewToolbarFilterMatch,
  type ViewToolbarFilterMenuProps,
} from "./view-toolbar-filters";

/* -------------------------------------------------------------------------- */
/*                                    Types                                   */
/* -------------------------------------------------------------------------- */

export type ViewToolbarViewItem = {
  id: string;
  label: string;
  kind: "system" | "saved";
  icon?: ReactNode;
  /** Shown with the name when the view is pointed at or focused. */
  description?: string;
  /** Saved views only. Set false to hide Edit for this view while `onEditSavedView` is set. */
  canEdit?: boolean;
  /** Saved views only. Set false to hide rename for this view while `onRenameSavedView` is set. */
  canRename?: boolean;
  /** Saved views only. Set false to hide delete for this view while `onDeleteSavedView` is set. */
  canDelete?: boolean;
  /** Saved views only. It was opened, and the filters have changed since. A dot marks it. */
  changed?: boolean;
};

/** The view that is being made (`viewId` is null) or edited in a form below the toolbar. */
export type ViewToolbarViewEditor = {
  viewId: string | null;
  /** The name typed so far. */
  label: string;
  icon?: ReactNode;
};

export type ViewToolbarFilterOption = {
  value: string;
  label: string;
  icon?: ReactNode;
  badge?: string;
  /** A second, quieter line that tells options with the same name apart. */
  description?: string;
};

/** The word between a filter's field and its values, such as `any of`. */
export type ViewToolbarFilterOperator = {
  value: string;
  options: readonly { value: string; label: string }[];
  onChange?: (value: string) => void;
};

export type ViewToolbarFilterCategory<TField extends string = string> = {
  id: TField;
  label: string;
  icon?: ReactNode;
  options: readonly ViewToolbarFilterOption[];
  /** Options are still arriving; shown in place of "No matching options". */
  loading?: boolean;
  /**
   * Finds the options on the server, for a list too long to load whole. The field then always has a
   * search box, `options` holds what was found, and an empty query is sent when it closes.
   */
  onSearch?: (query: string) => void;
  /** Set when the options did not load. */
  loadError?: { title: string; onRetry: () => void };
  /** In place of "No matching options", when that needs more words. */
  emptyLabel?: string;
  /** Called when the category's options are first shown, to load them lazily. */
  onOpen?: () => void;
  /** `one` when a new choice replaces the last, such as a status or a period. `many` by default. */
  choice?: "one" | "many";
  /** Listed below the line, for fields that are needed less often. */
  secondary?: boolean;
  /**
   * How the values are matched. The active filter shows it, and people can change it there. `none`
   * leaves out the word between the field and its value, as in: Translated by Agent.
   */
  operator?: ViewToolbarFilterOperator | "none";
  /** More controls below the options, such as two dates for a period of one's own. */
  footer?: ReactNode;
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
  /** Before the value, such as someone's avatar. */
  valueIcon?: ReactNode;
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

/**
 * A size people step up and down in the display menu, which stays open. Leave out a handler where
 * its button does nothing: at the largest, the smallest or the normal size.
 */
export type ViewToolbarDisplayStepper = {
  id: string;
  label: string;
  /** Such as "125%". Pressing it goes back to the normal size. */
  value: string;
  decreaseLabel: string;
  increaseLabel: string;
  resetLabel: string;
  onDecrease?: () => void;
  onIncrease?: () => void;
  onReset?: () => void;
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
            shape="pill"
            {...withoutLayoutOverrides(props)}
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
  children,
  ...props
}: WithoutStyling<React.ComponentProps<"header">> & { variant?: ViewToolbarVariant }) {
  return (
    <header
      {...withoutLayoutOverrides(props)}
      data-slot="view-toolbar"
      className={cn(
        "flex min-h-12 w-full min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-border py-2",
        // The views slide beside the controls, or above them when there is a search field or a select.
        "max-sm:has-data-[slot=view-toolbar-views]:has-data-[slot=view-toolbar-controls]:not-has-data-no-bar:not-has-data-[slot=input-group]:not-has-data-[slot=select-trigger]:flex-nowrap max-sm:has-data-[slot=view-toolbar-views]:gap-x-1",
        variant === "bar" && "bg-background px-4",
        // As high as with a main button, so the list stays put when one arrives with the permissions.
        variant === "page" && "sm:min-h-[3.3125rem]",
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
  /** Names the built-in views when they are something else, such as languages. */
  label?: string;
  views: readonly ViewToolbarViewItem[];
  selectedViewId: string;
  onSelectView: (viewId: string) => void;
  /** Opens the form for a new view. In a feature, `SavedViewEditor` is that form. */
  onNewView?: () => void;
  /** The list has filters that no saved view holds, so the button offers to save them. */
  hasUnsavedState?: boolean;
  /** Set while the form is open. A new view shows as a pill with what was picked so far. */
  viewEditor?: ViewToolbarViewEditor | null;
  /** Closes the form without saving, when the new view's pill is pressed again. */
  onCloseViewEditor?: () => void;
  /** Opens the form for a saved view. */
  onEditSavedView?: (viewId: string) => void;
  /** Saves the current state in a saved view that is `changed`. */
  onUpdateSavedView?: (viewId: string) => void;
  onDeleteSavedView?: (viewId: string) => void;
  /** Double-clicking the view, or F2, edits its name in place. */
  onRenameSavedView?: (viewId: string, name: string) => void;
  /** Says beside the saved views that one was just updated or deleted, with its Undo button. */
  savedViewResult?: ReactNode;
  /** Set when the saved views didn't load. Offers to load them again. */
  onRetrySavedViews?: () => void;
  maxSavedViewNameLength?: number;
  /** Saved views that show as pills. The rest are in a menu, so a long list stays one line. */
  maxVisibleSavedViews?: number;
};

/** The first few saved views, and always the ones in use. */
function splitSavedViews(
  views: readonly ViewToolbarViewItem[],
  selectedViewId: string,
  maxVisible: number,
) {
  const inUse = (view: ViewToolbarViewItem) => view.id === selectedViewId || view.changed;
  // One view left over takes less room as a pill than as a menu.
  if (views.length <= maxVisible + 1) return { shown: views, more: [] };
  let room = maxVisible - views.filter(inUse).length;
  const shown = views.filter((view) => inUse(view) || room-- > 0);
  return { shown, more: views.filter((view) => !shown.includes(view)) };
}

/**
 * Editorial Quiet view strip: borderless system views that wash with Dew tint
 * (`bg-primary-muted text-primary`) when active, separated by a hairline divider
 * from distinct bordered saved-view pills.
 */
export const ViewToolbarViews = observer(function ViewToolbarViews({
  label,
  views,
  selectedViewId,
  onSelectView,
  onNewView,
  hasUnsavedState = false,
  viewEditor = null,
  onCloseViewEditor,
  onEditSavedView,
  onUpdateSavedView,
  onDeleteSavedView,
  onRenameSavedView,
  savedViewResult,
  onRetrySavedViews,
  maxSavedViewNameLength = 60,
  maxVisibleSavedViews = 5,
}: ViewToolbarViewsProps) {
  const intl = useIntl();
  // useState, not useMemo: the React Compiler treats a value memoised once as constant and caches
  // what render reads from it, so this MobX store's changes would never show.
  const [ui] = useState(() => new ViewToolbarViewsUiStore());

  // The form below the toolbar takes the focus with it when it closes, so give it back here.
  const editorOpener = useRef<HTMLButtonElement | null>(null);
  const editorOpen = viewEditor !== null;
  useEffect(() => {
    if (!editorOpen) return;
    return () => {
      const { activeElement } = document;
      if (!activeElement || activeElement === document.body) editorOpener.current?.focus();
    };
  }, [editorOpen]);

  // On a phone the views slide sideways, so the open one can start out of sight.
  const viewsRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const strip = viewsRef.current;
    if (!strip) return;
    const showOpenView = () => {
      const open = strip.querySelector('[aria-pressed="true"]');
      if (!open || strip.scrollWidth <= strip.clientWidth) return;
      const { left, right } = open.getBoundingClientRect();
      const edges = strip.getBoundingClientRect();
      if (left < edges.left || right > edges.right) {
        strip.scrollBy({ left: (left + right - edges.left - edges.right) / 2 });
      }
    };
    showOpenView();
    // The buttons beside the views can come later, and leave less room for them.
    const observer = new ResizeObserver(showOpenView);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [selectedViewId]);

  function commitRename(view: ViewToolbarViewItem) {
    const name = ui.finishRename(view.label);
    if (name) {
      onRenameSavedView?.(view.id, name);
    }
  }

  const systemViews = views.filter((v) => v.kind === "system");
  const savedViews = views.filter((v) => v.kind === "saved");
  const { shown, more } = splitSavedViews(savedViews, selectedViewId, maxVisibleSavedViews);
  const changedView = onUpdateSavedView ? savedViews.find((view) => view.changed) : undefined;
  const newView = viewEditor?.viewId === null ? viewEditor : null;
  const newViewMessage = !hasUnsavedState
    ? viewToolbarMessages.newView
    : changedView
      ? viewToolbarMessages.saveAsNewView
      : viewToolbarMessages.saveView;
  const showsSaved = savedViews.length > 0 || Boolean(onNewView) || Boolean(onRetrySavedViews);

  return (
    <div
      data-slot="view-toolbar-views"
      ref={viewsRef}
      className="flex min-w-0 flex-wrap items-start gap-2 max-sm:no-scrollbar max-sm:-my-2 max-sm:flex-1 max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:overscroll-x-contain max-sm:py-2 max-sm:pe-6 max-sm:ltr:mask-r-from-[calc(100%-1.5rem)] max-sm:rtl:mask-l-from-[calc(100%-1.5rem)]"
    >
      {systemViews.length > 0 ? (
        <div
          role="group"
          aria-label={label ?? intl.formatMessage(viewToolbarMessages.builtInViews)}
          className="flex min-w-0 flex-wrap items-center gap-0.5 max-sm:shrink-0 max-sm:flex-nowrap"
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
                        "relative touch-area inline-flex h-7 max-w-48 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-[background-color,color,transform] duration-feedback ease-out-quint focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-safe:active:scale-[0.97]",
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

      {systemViews.length > 0 && showsSaved ? (
        <span className="flex h-7 shrink-0 items-center" aria-hidden>
          <span className="h-3.5 w-px bg-border" />
        </span>
      ) : null}

      {showsSaved ? (
        <div
          role="group"
          aria-label={intl.formatMessage(viewToolbarMessages.savedViews)}
          className="flex min-w-40 flex-1 flex-wrap items-center gap-1.5"
        >
          {shown.map((view) => {
            const active = view.id === selectedViewId;
            const canDelete = Boolean(onDeleteSavedView) && view.canDelete !== false;
            const canRename = Boolean(onRenameSavedView) && view.canRename !== false;
            const canUpdate = Boolean(onUpdateSavedView) && Boolean(view.changed);
            const canEdit = Boolean(onEditSavedView) && view.canEdit !== false;
            const hasMenu = canEdit || canRename || canDelete || canUpdate;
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
                    if (isComposing(event)) return;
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
                    : view.changed
                      ? "border-primary-border border-dashed bg-card text-foreground"
                      : "border-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted",
                )}
              >
                <Tooltip whenTruncated={!view.description}>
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
                          "relative touch-area inline-flex h-full min-w-0 items-center gap-1.5 rounded-full ps-2.5 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50",
                          hasMenu ? "pe-1" : "pe-2.5",
                        )}
                      />
                    }
                  >
                    <span className="shrink-0 text-primary">
                      {view.icon ?? (
                        <BookmarkIcon className="size-3.5" weight="duotone" aria-hidden />
                      )}
                    </span>
                    <span className="truncate leading-5">{view.label}</span>
                    {view.changed ? (
                      <>
                        <span className="size-1.5 shrink-0 rounded-full bg-primary" aria-hidden />
                        <VisuallyHidden>
                          {intl.formatMessage(viewToolbarMessages.viewChanged)}
                        </VisuallyHidden>
                      </>
                    ) : null}
                  </TooltipTrigger>
                  <TooltipContent>
                    {view.label}
                    {view.description ? (
                      <Text size="xsmall" tone="inherit" weight="regular" breakBehavior="word">
                        {view.description}
                      </Text>
                    ) : null}
                  </TooltipContent>
                </Tooltip>
                {hasMenu ? (
                  <DropdownMenu>
                    <DropdownMenuTrigger
                      render={
                        <button
                          type="button"
                          onClick={(event) => {
                            editorOpener.current = event.currentTarget;
                          }}
                          aria-label={intl.formatMessage(viewToolbarMessages.savedViewOptions, {
                            name: view.label,
                          })}
                          className="relative touch-area me-1 inline-flex size-5 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors duration-feedback ease-out-quint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-open:bg-background/70 data-open:text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-background/70 [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground"
                        />
                      }
                    >
                      <DotsThreeIcon className="size-3.5" weight="bold" aria-hidden />
                    </DropdownMenuTrigger>
                    <DropdownMenuContent>
                      {canUpdate ? (
                        <DropdownMenuItem onClick={() => onUpdateSavedView?.(view.id)}>
                          <ArrowsClockwiseIcon aria-hidden />
                          {intl.formatMessage(viewToolbarMessages.updateView)}
                        </DropdownMenuItem>
                      ) : null}
                      {canEdit ? (
                        <DropdownMenuItem onClick={() => onEditSavedView?.(view.id)}>
                          <PencilSimpleIcon aria-hidden />
                          {intl.formatMessage(viewToolbarMessages.editView)}
                        </DropdownMenuItem>
                      ) : canRename ? (
                        <DropdownMenuItem onClick={() => ui.startRename(view.id, view.label)}>
                          <PencilSimpleIcon aria-hidden />
                          {intl.formatMessage(viewToolbarMessages.renameView)}
                        </DropdownMenuItem>
                      ) : null}
                      {canDelete ? (
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => onDeleteSavedView?.(view.id)}
                        >
                          <TrashIcon aria-hidden />
                          {intl.formatMessage(viewToolbarMessages.deleteView)}
                        </DropdownMenuItem>
                      ) : null}
                    </DropdownMenuContent>
                  </DropdownMenu>
                ) : null}
              </span>
            );
          })}

          {more.length > 0 ? (
            <DropdownMenu>
              <DropdownMenuTrigger
                render={<Button type="button" variant="quiet" size="compact" shape="pill" />}
              >
                {intl.formatMessage(viewToolbarMessages.moreViews, { count: more.length })}
              </DropdownMenuTrigger>
              <DropdownMenuContent maxHeight="medium">
                {more.map((view) => (
                  <DropdownMenuItem key={view.id} onClick={() => onSelectView(view.id)}>
                    {view.icon ?? <BookmarkIcon weight="duotone" aria-hidden />}
                    {view.label}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuContent>
            </DropdownMenu>
          ) : null}

          {onRetrySavedViews ? (
            <Button
              type="button"
              variant="quiet"
              size="compact"
              shape="pill"
              onClick={onRetrySavedViews}
            >
              <ArrowsClockwiseIcon data-icon="inline-start" aria-hidden />
              {intl.formatMessage(viewToolbarMessages.retrySavedViews)}
            </Button>
          ) : null}

          {changedView && !viewEditor ? (
            <Button
              type="button"
              variant="quiet"
              size="compact"
              shape="pill"
              onClick={() => onUpdateSavedView?.(changedView.id)}
            >
              <ArrowsClockwiseIcon data-icon="inline-start" aria-hidden />
              <span className="max-w-48 truncate">
                {intl.formatMessage(viewToolbarMessages.updateNamedView, {
                  name: changedView.label,
                })}
              </span>
            </Button>
          ) : null}

          {savedViewResult}

          {onNewView ? (
            <button
              type="button"
              aria-expanded={newView !== null}
              onClick={(event) => {
                editorOpener.current = event.currentTarget;
                if (newView) onCloseViewEditor?.();
                else onNewView();
              }}
              className={cn(
                "relative touch-area inline-flex h-7 max-w-48 items-center gap-1.5 rounded-full border border-dashed px-2.5 text-xs font-medium whitespace-nowrap outline-none transition-[background-color,border-color,color,transform] duration-feedback ease-out-quint focus-visible:ring-[3px] focus-visible:ring-ring/50 motion-safe:active:scale-[0.97]",
                newView
                  ? "border-primary-border bg-primary-muted text-primary"
                  : hasUnsavedState
                    ? "border-primary-border bg-card text-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted"
                    : "border-border text-muted-foreground [@media(hover:hover)_and_(pointer:fine)]:hover:bg-accent-muted [@media(hover:hover)_and_(pointer:fine)]:hover:text-foreground",
              )}
            >
              <span className="shrink-0">
                {newView?.icon ??
                  (hasUnsavedState ? (
                    <BookmarkIcon className="size-3.5 text-primary" aria-hidden />
                  ) : (
                    <PlusIcon className="size-3.5" aria-hidden />
                  ))}
              </span>
              <span className="truncate leading-5">
                {newView
                  ? newView.label || intl.formatMessage(viewToolbarMessages.newView)
                  : intl.formatMessage(newViewMessage)}
              </span>
            </button>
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
      className="flex shrink-0 flex-wrap items-center gap-1 max-sm:not-has-data-no-bar:flex-nowrap max-sm:has-data-no-bar:max-w-full max-sm:has-data-[slot=input-group]:w-full max-sm:has-data-[slot=input-group]:gap-2 max-sm:has-data-[slot=select-trigger]:w-full max-sm:has-data-[slot=select-trigger]:justify-between"
    >
      {children}
    </div>
  );
}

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
  steppers?: readonly ViewToolbarDisplayStepper[];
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
  steppers,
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
                  shape="pill"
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
                      className="h-7 w-42 max-w-[65%] rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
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
                        className="h-7 w-42 min-w-0 rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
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

            {selects?.length || steppers?.length ? (
              <div className="flex flex-col gap-2">
                {selects?.map((select) => (
                  <div key={select.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{select.label}</span>
                    <select
                      aria-label={select.label}
                      value={select.value}
                      onChange={(event) => select.onChange(event.target.value)}
                      className="h-7 w-42 max-w-[65%] rounded-lg border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                    >
                      {select.options.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
                {steppers?.map((stepper) => (
                  <div key={stepper.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="text-muted-foreground">{stepper.label}</span>
                    <ButtonGroup aria-label={stepper.label}>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-compact"
                        aria-label={stepper.decreaseLabel}
                        disabled={!stepper.onDecrease}
                        focusableWhenDisabled
                        onClick={stepper.onDecrease}
                      >
                        <MinusIcon aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="compact"
                        weight="regular"
                        aria-label={stepper.resetLabel}
                        disabled={!stepper.onReset}
                        disabledLook="plain"
                        focusableWhenDisabled
                        onClick={stepper.onReset}
                      >
                        <span className="min-w-9 text-center tabular-nums">{stepper.value}</span>
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="icon-compact"
                        aria-label={stepper.increaseLabel}
                        disabled={!stepper.onIncrease}
                        focusableWhenDisabled
                        onClick={stepper.onIncrease}
                      >
                        <PlusIcon aria-hidden />
                      </Button>
                    </ButtonGroup>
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
