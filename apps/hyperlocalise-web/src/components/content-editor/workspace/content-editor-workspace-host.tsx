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
  createContext,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { reaction } from "mobx";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";
import {
  CaretDoubleDownIcon,
  CaretDoubleLeftIcon,
  CaretDoubleRightIcon,
  CaretDoubleUpIcon,
  XIcon,
} from "@phosphor-icons/react";
import {
  Separator,
  TabCloseButton,
  TabsetCollapseButton,
  usePopoutWindows,
  useParentTabset,
  useParentTabsetState,
  useWorkspaceRef,
  Workspace,
  type BeforeModelChangeArgs,
  type DisableDropArgs,
  type HiddenTabBehavior,
  type KeyboardMoveAnnouncementArgs,
  type PopoutWindow,
  type PopoutWindows,
  type PopoutWorkspaceProps,
  type TabRenderProps,
  type WorkspaceChangedMeta,
  type WorkspaceClassNames,
  type WorkspaceProps,
} from "react-resizable-panels";

import { Button } from "@/components/ui/button";
import { Title, Text } from "@/components/ui/typography";
import { Box } from "@/components/ui/layout/box";
import { PopoutDocumentContext } from "@/components/ui/popout-document";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/primitives/cn";

import { ContentEditorLayoutOnboarding } from "./content-editor-layout-onboarding";
import { contentEditorLayoutOnboardingMessages as onboardingMessages } from "./content-editor-layout-onboarding.messages";
import { ContentEditorLayoutPanelMenu } from "./content-editor-layout-panel-menu";
import { ContentEditorLayoutToasts } from "./content-editor-layout-toasts";
import { ContentEditorViewBadge } from "@/packages/content-editor/arranging-panels/panel-badge";
import { contentEditorLayoutMessages as layoutMessages } from "@/packages/content-editor/arranging-panels/layout.messages";
import { ContentEditorWorkspaceCompass } from "@/packages/content-editor/arranging-panels/docking-compass";
import { contentEditorWorkspaceCompassMessages as compassMessages } from "@/packages/content-editor/arranging-panels/docking-compass.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import { useContentEditorDragThreshold } from "@/packages/content-editor/arranging-panels/use-drag-threshold";
import { CONTENT_EDITOR_WORKSPACE_ID, isRightToLeft } from "./content-editor-workspace-dom";
import {
  contentEditorDropPlaceFromModel,
  formatContentEditorDropPlace,
  panelName,
  type ContentEditorDropPlace,
} from "@/packages/content-editor/arranging-panels/drop-place";
import { contentEditorWorkspaceHostMessages as messages } from "./content-editor-workspace-host.messages";
import { CONTENT_EDITOR_TIPS } from "./store/content-editor-guidance-store";
import { isContentEditorLayoutChangeBlockedByLock } from "@/packages/content-editor/arranging-panels/layout-store";
import {
  CONTENT_EDITOR_VIEWS,
  getContentEditorView,
  type ContentEditorViewDefinition,
} from "@/packages/content-editor/arranging-panels/panels";
import { ContentEditorViewOutlet } from "./views/content-editor-view-outlet";
import { useViewAvailabilityContext } from "./views/use-content-editor-view-availability";
import {
  CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID,
  isContentEditorViewId,
  type ContentEditorLayoutModel,
  type ContentEditorLayoutTab,
  type ContentEditorLayoutTabData,
  type ContentEditorLayoutTabset,
  type ContentEditorLayoutTabsetData,
} from "@/packages/content-editor/arranging-panels/layout-model";
import { selectViewBadge } from "./views/content-editor-workspace-view-model";

import {
  ContentEditorEditorPanelSkeleton,
  ContentEditorIntelligencePanelSkeleton,
} from "@/packages/content-editor/arranging-panels/panel-skeletons";
import { ContentEditorSideBySidePanelSkeleton } from "../side-by-side/content-editor-side-by-side-panel";

/*
 * The dockable workspace. This is the only module that imports react-resizable-panels'
 * `Workspace`: if the library has to be swapped, only this file changes.
 */

type TabData = ContentEditorLayoutTabData;
type TabsetData = ContentEditorLayoutTabsetData;

/**
 * Main and popout workspaces share a drag group, so tabs can move between windows. A drag
 * group makes mouse drags the browser's drag and drop, so the main workspace only joins it
 * while a popout is open; otherwise its drags keep the 6px threshold.
 */
const DRAG_GROUP = "content-editor-workspace";
const WORKSPACE_ID = CONTENT_EDITOR_WORKSPACE_ID;

/** The open popout windows, for the controls that pop a view out (HL-1047). */
export const ContentEditorWorkspacePopoutsContext = createContext<PopoutWindows<
  TabData,
  TabsetData
> | null>(null);

// Tabs placed beside the content stack into a 46px rail of icons, like today's Details rail.
const HEADER_CLASS_NAME =
  "flex shrink-0 items-center gap-1 border-b border-border bg-background px-1 data-[tab-placement=left]:flex-col-reverse data-[tab-placement=left]:justify-end data-[tab-placement=left]:border-e data-[tab-placement=left]:border-b-0 data-[tab-placement=left]:bg-muted-opaque data-[tab-placement=left]:px-0 data-[tab-placement=left]:py-1.5 data-[tab-placement=right]:flex-col-reverse data-[tab-placement=right]:justify-end data-[tab-placement=right]:border-s data-[tab-placement=right]:border-b-0 data-[tab-placement=right]:bg-muted-opaque data-[tab-placement=right]:px-0 data-[tab-placement=right]:py-1.5";

/**
 * A rail's icons. The open panel's icon sits on a tile (`after`) that runs into the panel in
 * the panel's own color, over the rail's border, so the two read as one shape. Of a collapsed
 * sidebar no panel is open, so none of its icons looks selected (`rail-open`, globals.css).
 */
const RAIL_TAB_CLASS_NAME = cn(
  "in-data-[tab-placement=left]:size-9 in-data-[tab-placement=left]:justify-center in-data-[tab-placement=left]:rounded-lg in-data-[tab-placement=left]:px-0",
  "in-data-[tab-placement=right]:size-9 in-data-[tab-placement=right]:justify-center in-data-[tab-placement=right]:rounded-lg in-data-[tab-placement=right]:px-0",
  "rail-closed:not-hover:bg-transparent rail-closed:not-hover:text-muted-foreground",
  "rail-open:bg-transparent rail-open:text-primary",
  "rail-open:after:pointer-events-none rail-open:after:absolute rail-open:after:inset-y-0 rail-open:after:-z-1 rail-open:after:border rail-open:after:border-border rail-open:after:bg-background rail-open:after:content-['']",
  // 4.5px from the icon to the rail's border, and the 1px border itself.
  "rail-open:data-[tab-placement=left]:after:start-0 rail-open:data-[tab-placement=left]:after:-end-[5.5px] rail-open:data-[tab-placement=left]:after:rounded-s-lg rail-open:data-[tab-placement=left]:after:border-e-0",
  "rail-open:data-[tab-placement=right]:after:-start-[5.5px] rail-open:data-[tab-placement=right]:after:end-0 rail-open:data-[tab-placement=right]:after:rounded-e-lg rail-open:data-[tab-placement=right]:after:border-s-0",
);

function isOnlyEditorTabset(tabset: ContentEditorLayoutTabset) {
  return tabset.tabs.length === 1 && tabset.tabs[0]?.data?.view === "segment";
}

/**
 * Where a dragged panel will land among a tabset's tabs: a bar on the side of the tab it
 * drops before or after, across a rail's icons and between a tab bar's names.
 */
const TAB_DROP_MARK_CLASS_NAME = cn(
  "before:pointer-events-none before:absolute before:hidden before:rounded-full before:bg-primary-solid before:content-['']",
  "data-drop-before:before:block data-drop-after:before:block",
  // Tab bars: an upright bar at the tab's start or end.
  "before:inset-y-1 before:w-0.5 data-drop-before:before:-start-[3px] data-drop-after:before:-end-[3px]",
  // Rails: a level bar above or below the icon.
  "in-data-[tab-placement=left]:before:inset-x-1 in-data-[tab-placement=left]:before:inset-y-auto in-data-[tab-placement=left]:before:h-0.5 in-data-[tab-placement=left]:before:w-auto",
  "in-data-[tab-placement=right]:before:inset-x-1 in-data-[tab-placement=right]:before:inset-y-auto in-data-[tab-placement=right]:before:h-0.5 in-data-[tab-placement=right]:before:w-auto",
  "in-data-[tab-placement=left]:data-drop-before:before:start-1 in-data-[tab-placement=left]:data-drop-before:before:-top-[3px] in-data-[tab-placement=left]:data-drop-after:before:end-1 in-data-[tab-placement=left]:data-drop-after:before:-bottom-[3px]",
  "in-data-[tab-placement=right]:data-drop-before:before:start-1 in-data-[tab-placement=right]:data-drop-before:before:-top-[3px] in-data-[tab-placement=right]:data-drop-after:before:end-1 in-data-[tab-placement=right]:data-drop-after:before:-bottom-[3px]",
);

const CLASS_NAMES: WorkspaceClassNames<TabData, TabsetData> = {
  // The header comes before the panels for top and left tabs, and after them otherwise.
  // Fill the panel, so tall content (the grid) scrolls inside its view, not the whole panel.
  // The string editor tucked away beside the grid leaves no strip: it opens again with the
  // file preview (syncContentEditorEditorWithPreview), so there is nothing to click.
  tabset: (tabset) =>
    cn(
      "flex size-full min-h-0 min-w-0 flex-col bg-background data-[tab-placement=left]:flex-row data-[tab-placement=right]:flex-row",
      // An area tucked away because none of its panels apply to the file leaves no strip
      // either: it would have no tab to show.
      tabset.collapsed && (isOnlyEditorTabset(tabset) || tabset.data?.autoTucked) && "hidden",
    ),
  tabPanels: "min-h-0 min-w-0 flex-1",
  // A centre with one surface needs no tab strip: it looks the way the editor does today.
  header: (tabset) =>
    tabset.data?.role === "center" && tabset.tabs.length <= 1 ? "hidden" : HEADER_CLASS_NAME,
  // A rail's tab list runs the rail's full height, so a panel dropped below the last icon
  // still lands in the rail (at its end) instead of nowhere.
  // Top and bottom strips scroll sideways once their tabs don't fit, so no tab is squeezed
  // until its badge and close button sit over the next one.
  // `isolate` keeps the open icon's tile above the rail and below the icon.
  tabList:
    "isolate flex min-w-0 items-center gap-0.5 py-1 data-[tab-placement=top]:flex-1 data-[tab-placement=top]:overflow-x-auto data-[tab-placement=top]:px-1 data-[tab-placement=top]:[scrollbar-width:none] data-[tab-placement=bottom]:flex-1 data-[tab-placement=bottom]:overflow-x-auto data-[tab-placement=bottom]:px-1 data-[tab-placement=bottom]:[scrollbar-width:none] data-[tab-placement=left]:min-h-0 data-[tab-placement=left]:w-11.25 data-[tab-placement=left]:flex-1 data-[tab-placement=left]:flex-col data-[tab-placement=left]:gap-1 data-[tab-placement=right]:min-h-0 data-[tab-placement=right]:w-11.25 data-[tab-placement=right]:flex-1 data-[tab-placement=right]:flex-col data-[tab-placement=right]:gap-1",
  tab: cn(
    "relative flex h-(--editor-header-h,2rem) min-w-0 shrink-0 cursor-default items-center gap-1.5 rounded-md px-2 text-xs font-medium text-muted-foreground outline-none select-none hover:bg-accent-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-tab-selected:bg-muted data-tab-selected:text-foreground",
    RAIL_TAB_CLASS_NAME,
    TAB_DROP_MARK_CLASS_NAME,
  ),
  toolbar:
    "ms-auto flex items-center gap-0.5 px-1 in-data-[tab-placement=left]:ms-0 in-data-[tab-placement=left]:flex-col in-data-[tab-placement=left]:px-0 in-data-[tab-placement=right]:ms-0 in-data-[tab-placement=right]:flex-col in-data-[tab-placement=right]:px-0",
  tabContent: "flex h-full min-h-0 min-w-0 flex-col overflow-hidden",
  // The landing preview: a translucent primary fill where the panel will go.
  dropIndicator:
    "rounded-md bg-primary-muted ring-2 ring-primary/60 ring-inset transition-[inset,width,height] duration-75",
  dragPreview:
    "rounded-md border border-border bg-popover px-2 py-1 text-xs font-medium text-popover-foreground shadow-floating",
};

/** The slot of the tabset a component is rendered in, derived from the layout. */
function useParentTabsetSlot() {
  // Calls a store method: the React Compiler would cache its answer.
  "use no memo";
  const tabset = useParentTabset();
  const layout = useContentEditorWorkspace().layout;
  return tabset ? layout.slotOf(tabset.id) : null;
}

const ContentEditorWorkspaceTab = observer(function ContentEditorWorkspaceTab({
  tab,
  tabProps,
}: {
  tab: ContentEditorLayoutTab;
  tabProps: TabRenderProps;
}) {
  const intl = useIntl();
  const tabset = useParentTabsetState();
  const slot = useParentTabsetSlot();
  const store = useContentEditorWorkspace();
  const { layout, guidance } = store;
  const locked = layout.locked;
  const view = getContentEditorView(tab.data.view);
  const Icon = view.icon;
  const label = intl.formatMessage(view.title);
  // What the panel holds for the current string, so it shows without opening the panel.
  const badge = selectViewBadge(store, view.id);
  const labelWithCount = badge
    ? intl.formatMessage(messages.tabWithCount, { panel: label, count: badge.count })
    : label;
  const availability = useViewAvailabilityContext();
  const placement = tabProps["data-tab-placement"];
  const isRail = placement === "left" || placement === "right";
  // A panel with nothing for this file or project (Source text where source can't be edited)
  // keeps its place in the layout but shows no tab.
  if (!view.availableFor(availability)) {
    return null;
  }
  const isSide = slot === "left" || slot === "right";
  // Rails, and side panels collapsed to a strip, show icons named by a tooltip. Top and
  // bottom panels collapse to a bar that keeps the tab names.
  if (!isRail && !(tabset?.isCollapsed && isSide)) {
    const content = (
      <>
        <Icon className="size-3.5 shrink-0" aria-hidden />
        <Text tagName="span" maxWidth="10rem" lineClamp={1} size="inherit">
          {label}
        </Text>
        {/* The space keeps the name and the count two words for tools that read the text. */}
        {badge ? " " : null}
        {badge ? <ContentEditorViewBadge badge={badge} /> : null}
        {/* Closing a panel only hides it; surfaces can't be closed, so they get no button. */}
        {locked ? null : (
          <TabCloseButton
            aria-label={intl.formatMessage(layoutMessages.hidePanel, { panel: label })}
            title={intl.formatMessage(layoutMessages.hidePanel, { panel: label })}
            className="-me-1 inline-flex size-4 items-center justify-center rounded-sm text-muted-foreground hover:bg-background hover:text-foreground"
          >
            <XIcon className="size-3.5" aria-hidden />
          </TabCloseButton>
        )}
      </>
    );
    // Until someone has moved a panel once, tool tabs say how.
    if (locked || view.kind !== "tool" || guidance.hasSeen(CONTENT_EDITOR_TIPS.tabTooltip)) {
      return (
        <div {...tabProps} aria-label={labelWithCount}>
          {content}
        </div>
      );
    }
    return (
      <Tooltip>
        <TooltipTrigger render={<div {...tabProps} aria-label={labelWithCount} />}>
          {content}
        </TooltipTrigger>
        <TooltipContent side={slot === "top" ? "bottom" : "top"}>
          {intl.formatMessage(onboardingMessages.tabHint)}
        </TooltipContent>
      </Tooltip>
    );
  }
  const opensLeft = placement === "right" || (!isRail && slot === "right");
  return (
    <Tooltip>
      <TooltipTrigger render={<div {...tabProps} aria-label={labelWithCount} />}>
        <Box tagName="span" position="relative" display="inline-flex">
          <Icon className="size-5 shrink-0" aria-hidden />
          {badge ? <ContentEditorViewBadge badge={badge} pinned /> : null}
        </Box>
      </TooltipTrigger>
      <TooltipContent side={opensLeft ? "left" : "right"}>{label}</TooltipContent>
    </Tooltip>
  );
});

const COLLAPSE_ICONS = {
  left: CaretDoubleLeftIcon,
  right: CaretDoubleRightIcon,
  top: CaretDoubleUpIcon,
  bottom: CaretDoubleDownIcon,
} as const;

const HEADER_BUTTON_CLASS_NAME =
  "inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-accent-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring focus-visible:outline-hidden";

/** A sidebar panel's header: its rail icon and name (the rail shows only icons), « / » and ⋯. */
const ContentEditorWorkspaceSidebarHeader = observer(function ContentEditorWorkspaceSidebarHeader({
  view,
}: {
  view: ContentEditorViewDefinition;
}) {
  const intl = useIntl();
  const tabset = useParentTabset();
  const state = useParentTabsetState();
  const slot = useParentTabsetSlot();
  const CollapseIcon = slot && slot !== "center" ? COLLAPSE_ICONS[slot] : CaretDoubleRightIcon;
  const canCollapse = Boolean(tabset && state?.isCollapsible && !state.isMaximized);
  const label = intl.formatMessage(messages.collapsePanel);
  const Icon = view.icon;
  return (
    <Box
      display="flex"
      flexSize="fixed"
      minHeight="bar"
      alignY="center"
      spacing="0.5u"
      border="bottom"
      paddingStart="1.5u"
      paddingEnd="0.5u"
    >
      <Icon className="me-1 size-4 shrink-0 text-primary" aria-hidden />
      <Title
        tagName="h2"
        minWidth="0"
        flexSize="grow"
        lineClamp={1}
        typographyRole="row-title"
        tone="content"
      >
        <FormattedMessage {...view.title} />
      </Title>
      {canCollapse ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                variant="quiet"
                size="icon-compact"
                aria-label={label}
                onClick={() => tabset?.collapse()}
              />
            }
          >
            <CollapseIcon className="rtl:-scale-x-100" aria-hidden />
          </TooltipTrigger>
          <TooltipContent>{label}</TooltipContent>
        </Tooltip>
      ) : null}
      {tabset ? <ContentEditorLayoutPanelMenu view={view} tabsetId={tabset.id} /> : null}
    </Box>
  );
});

/** A tool's name above its content, since a rail tab shows only its icon. */
const ContentEditorWorkspaceTabContent = observer(function ContentEditorWorkspaceTabContent({
  tab,
}: {
  tab: ContentEditorLayoutTab;
}) {
  const view = getContentEditorView(tab.data.view);
  const tabset = useParentTabset();
  const layout = useContentEditorWorkspace().layout;
  if (view.kind === "surface") {
    return <ContentEditorViewOutlet id={tab.data.view} />;
  }
  // Tabs in a strip already show their names; a rail shows only icons.
  const placement = tabset ? layout.tabsetOf(tabset.id)?.tabPlacement : undefined;
  const isRail = placement === "left" || placement === "right";
  return (
    <>
      {isRail ? <ContentEditorWorkspaceSidebarHeader view={view} /> : null}
      <Box
        display="flex"
        minHeight="0"
        flexSize="grow"
        flexDirection="column"
        data-testid={`content-editor-panel-${view.id}`}
      >
        <ContentEditorViewOutlet id={tab.data.view} />
      </Box>
    </>
  );
});

/** The ⋯ menu of a top or bottom panel, for the panel it shows. */
const ContentEditorWorkspaceTabsetPanelMenu = observer(
  function ContentEditorWorkspaceTabsetPanelMenu() {
    const tabset = useParentTabset();
    const state = useParentTabsetState();
    const layout = useContentEditorWorkspace().layout;
    const model = tabset ? layout.tabsetOf(tabset.id) : null;
    const selected =
      model?.tabs.find((tab) => tab.id === state?.selectedTabId) ?? model?.tabs[0] ?? null;
    if (!tabset || !selected) {
      return null;
    }
    return (
      <ContentEditorLayoutPanelMenu
        view={getContentEditorView(selected.data.view)}
        tabsetId={tabset.id}
      />
    );
  },
);

function ContentEditorWorkspaceTabLabel({ tab }: { tab: ContentEditorLayoutTab }) {
  const intl = useIntl();
  return <>{intl.formatMessage(getContentEditorView(tab.data.view).title)}</>;
}

/** Collapses a top or bottom panel to a bar of its tab names. */
const ContentEditorWorkspaceCollapseButton = observer(
  function ContentEditorWorkspaceCollapseButton() {
    const intl = useIntl();
    const slot = useParentTabsetSlot();
    return (
      <TabsetCollapseButton
        // `aria-expanded` carries the state, so the name stays the same.
        aria-label={intl.formatMessage(messages.collapsePanel)}
        className={HEADER_BUTTON_CLASS_NAME}
        title={({ isCollapsed }) =>
          intl.formatMessage(isCollapsed ? messages.expandPanel : messages.collapsePanel)
        }
      >
        {({ isCollapsed }) => {
          // A bottom panel tucks down and opens up; a top panel the other way round.
          const Icon =
            (slot === "bottom") === isCollapsed ? CaretDoubleUpIcon : CaretDoubleDownIcon;
          return <Icon className="size-3.5" aria-hidden />;
        }}
      </TabsetCollapseButton>
    );
  },
);

function ContentEditorWorkspaceEmptyTabset() {
  const intl = useIntl();
  return (
    <Box
      display="flex"
      height="full"
      alignY="center"
      alignX="center"
      padding="2u"
      textSize="xsmall"
      textTone="subtle"
    >
      {intl.formatMessage(messages.emptyPanel)}
    </Box>
  );
}

// Stable render functions, so the workspace doesn't re-render every tab's content.
const renderTabContent = (tab: ContentEditorLayoutTab) => (
  <ContentEditorWorkspaceTabContent tab={tab} />
);
/**
 * The panels library activates a focused tab on Enter or Space whatever the modifiers, and
 * activating the selected tab of an open sidebar collapses it. A chord such as Ctrl/Cmd+Alt+Enter
 * (maximize the centre) is a shortcut, so it doesn't reach the tab.
 */
function withoutChordActivation(props: TabRenderProps): TabRenderProps {
  return {
    ...props,
    onKeyDown: (event) => {
      if (
        (event.key === "Enter" || event.key === " ") &&
        (event.ctrlKey || event.metaKey || event.altKey)
      ) {
        return;
      }
      props.onKeyDown?.(event);
    },
  };
}
const renderTab = (tab: ContentEditorLayoutTab, props: TabRenderProps) => (
  <ContentEditorWorkspaceTab tab={tab} tabProps={withoutChordActivation(props)} />
);
const renderDragPreview = (tab: ContentEditorLayoutTab) => (
  <ContentEditorWorkspaceTabLabel tab={tab} />
);
// Sidebars with a rail put these in the open panel's header instead; the centre's strip is
// hidden while it has one surface.
const renderTabsetToolbar = (tabset: ContentEditorLayoutTabset) =>
  tabset.collapsible && tabset.tabPlacement !== "left" && tabset.tabPlacement !== "right" ? (
    <>
      {/* The editor beside the preview opens and closes with the preview, not by hand. */}
      {isOnlyEditorTabset(tabset) ? null : <ContentEditorWorkspaceCollapseButton />}
      <ContentEditorWorkspaceTabsetPanelMenu />
    </>
  ) : null;
const renderEmptyTabset = () => <ContentEditorWorkspaceEmptyTabset />;
const renderSeparator = () => (
  <Separator className="relative w-px bg-border outline-none after:absolute after:inset-y-0 after:start-1/2 after:w-1 after:-translate-x-1/2 focus-visible:bg-ring aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:inset-x-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:after:-translate-y-1/2 rtl:after:translate-x-1/2" />
);

/** Tools can split the centre, but never join it as tabs: the centre holds surfaces. */
export function disableContentEditorLayoutDrop({ target }: DisableDropArgs<TabData, TabsetData>) {
  if ("edge" in target || target.tabsetId !== CONTENT_EDITOR_LAYOUT_CENTER_TABSET_ID) {
    return false;
  }
  return "index" in target || target.region === "center";
}

/**
 * Announces keyboard moves (Ctrl+M, the arrow keys, Enter) in the same words as the drag
 * caption, and shows that caption while a place is chosen.
 */
function useKeyboardMoveAnnouncement(containerRef: { current: HTMLElement | null }) {
  const intl = useIntl();
  const [keyboardPlace, setKeyboardPlace] = useState<ContentEditorDropPlace | null>(null);
  const getKeyboardMoveAnnouncement = useCallback(
    (args: KeyboardMoveAnnouncementArgs<TabData, TabsetData>) => {
      const view = args.tab.data?.view ?? args.tab.id;
      if (!isContentEditorViewId(view)) {
        return args.defaultAnnouncement;
      }
      const panel = panelName(intl, view);
      switch (args.type) {
        case "start":
          setKeyboardPlace(null);
          return intl.formatMessage(
            args.targetCount === 0
              ? compassMessages.keyboardMoveUnavailable
              : compassMessages.keyboardMoveStart,
            { panel },
          );
        case "target":
        case "drop": {
          const place = args.target
            ? contentEditorDropPlaceFromModel(args.model, args.target, {
                isRtl: isRightToLeft(containerRef.current),
              })
            : null;
          setKeyboardPlace(args.type === "target" ? place : null);
          if (!place) {
            return args.defaultAnnouncement;
          }
          const placeText = formatContentEditorDropPlace(intl, place);
          return args.type === "target"
            ? intl.formatMessage(compassMessages.keyboardMoveTarget, {
                place: placeText,
                position: args.targetIndex + 1,
                count: args.targetCount,
              })
            : intl.formatMessage(compassMessages.keyboardMoveDrop, { panel, place: placeText });
        }
        case "cancel":
          setKeyboardPlace(null);
          return intl.formatMessage(compassMessages.keyboardMoveCancel, { panel });
      }
    },
    [containerRef, intl],
  );
  return { keyboardPlace, getKeyboardMoveAnnouncement };
}

/**
 * A workspace with its docking compass. The wrapper positions the compass over the
 * workspace, in whichever window's document it renders.
 */
function ContentEditorDockedWorkspace({
  className,
  ...props
}: WorkspaceProps<TabData, TabsetData>) {
  const guidance = useContentEditorWorkspace().guidance;
  const containerRef = useRef<HTMLDivElement>(null);
  const { keyboardPlace, getKeyboardMoveAnnouncement } = useKeyboardMoveAnnouncement(containerRef);
  useContentEditorDragThreshold(containerRef);
  return (
    <Box ref={containerRef} flexSize="fill" position="relative" display="flex" height="full">
      <Workspace<TabData, TabsetData>
        {...props}
        className={cn("h-full min-h-0 min-w-0 flex-1", className)}
        getKeyboardMoveAnnouncement={getKeyboardMoveAnnouncement}
      />
      <ContentEditorWorkspaceCompass
        containerRef={containerRef}
        keyboardPlace={keyboardPlace}
        isHintSeen={() => guidance.hasSeen(CONTENT_EDITOR_TIPS.dragHint)}
        onHintSeen={() => guidance.markSeen(CONTENT_EDITOR_TIPS.dragHint)}
      />
    </Box>
  );
}

/**
 * Hidden tools keep their state but stop their effects, so they don't fetch. Surfaces you
 * type in stay mounted instead: stopping their effects tears down the text editor, which
 * doesn't come back when the tab is shown again (Grid after File preview).
 */
export function contentEditorHiddenTabBehavior(tab: ContentEditorLayoutTab): HiddenTabBehavior {
  const view = tab.data?.view;
  return view && isContentEditorViewId(view) && getContentEditorView(view).kind === "surface"
    ? "keep-mounted"
    : "activity";
}

/** Props every workspace (main and popouts) shares. */
const SHARED_WORKSPACE_PROPS = {
  classNames: CLASS_NAMES,
  lazyTabContent: true,
  hiddenTabBehavior: contentEditorHiddenTabBehavior,
  tabsetMinWidth: "12rem",
  tabsetMinHeight: "6rem",
  disableDrop: disableContentEditorLayoutDrop,
  renderTab,
  renderTabContent,
  renderDragPreview,
  renderTabsetToolbar,
  renderEmptyTabset,
  renderSeparator,
} satisfies Partial<WorkspaceProps<TabData, TabsetData>>;

/**
 * While the layout is locked, blocks the person's drags and closes (the library still
 * starts the drag) and says so with a toast that offers Unlock.
 */
function useContentEditorLayoutLockGuard() {
  const layout = useContentEditorWorkspace().layout;
  return useCallback(
    ({ reason }: BeforeModelChangeArgs<TabData, TabsetData>) => {
      if (!layout.locked || !isContentEditorLayoutChangeBlockedByLock(reason)) {
        return true;
      }
      layout.notifyChangeBlockedByLock();
      return false;
    },
    [layout],
  );
}

const ROOT_ATTRIBUTES = ["class", "lang", "dir", "style"] as const;

/**
 * Copies the main `<html>` class (`next/font` variables, the `next-themes` light/dark
 * class), `lang`, `dir` and `color-scheme` into a popout, and keeps them in sync.
 */
function syncPopoutRootAttributes(popout: PopoutWindow) {
  const source = document.documentElement;
  const target = popout.window.document.documentElement;
  const sync = () => {
    for (const name of ROOT_ATTRIBUTES) {
      const value = source.getAttribute(name);
      if (value === null) {
        target.removeAttribute(name);
      } else {
        target.setAttribute(name, value);
      }
    }
    target.style.colorScheme = getComputedStyle(source).colorScheme;
  };
  sync();
  const observer = new MutationObserver(sync);
  observer.observe(source, { attributes: true, attributeFilter: [...ROOT_ATTRIBUTES] });
  popout.window.addEventListener("pagehide", () => observer.disconnect(), { once: true });
}

/**
 * A popout window's workspace. It reports its model to the layout store, so the views it
 * shows count as visible and keep fetching.
 */
function ContentEditorPopoutWorkspace({
  popout,
  defaultModel,
  onModelChanged,
  workspaceRef,
}: PopoutWorkspaceProps<TabData, TabsetData> & { popout: PopoutWindow }) {
  const layout = useContentEditorWorkspace().layout;
  const lockGuard = useContentEditorLayoutLockGuard();
  const popoutId = popout.id;
  // The workspace reads its model once, when it mounts; later models arrive below.
  const [initialModel] = useState(defaultModel);

  useLayoutEffect(() => {
    layout.handlePopoutModelChanged(popoutId, initialModel);
    return () => layout.handlePopoutClosed(popoutId);
  }, [layout, popoutId, initialModel]);

  const handleModelChanged = useCallback(
    (model: ContentEditorLayoutModel, meta: WorkspaceChangedMeta) => {
      layout.handlePopoutModelChanged(popoutId, model);
      // The library closes the window once its last tab moves out.
      onModelChanged(model, meta);
    },
    [layout, popoutId, onModelChanged],
  );

  return (
    <PopoutDocumentContext value={popout.window.document}>
      <ContentEditorDockedWorkspace
        {...SHARED_WORKSPACE_PROPS}
        dragGroup={DRAG_GROUP}
        defaultModel={initialModel}
        workspaceRef={workspaceRef}
        onBeforeModelChange={lockGuard}
        onModelChanged={handleModelChanged}
        className="bg-background"
      />
    </PopoutDocumentContext>
  );
}

/**
 * Renders the editor's views in a dockable workspace, laid out from the saved layout of
 * the open file's family. Each family gets its own workspace instance.
 */
export const ContentEditorWorkspaceHost = observer(function ContentEditorWorkspaceHost({
  className,
  loading = false,
}: {
  className?: string;
  loading?: boolean;
}) {
  const store = useContentEditorWorkspace();
  const family = store.layoutFamily;
  const layout = store.layout;
  // Open the family's layout before paint, not while rendering: other observers read it.
  useLayoutEffect(() => {
    layout.openFamily(family);
  }, [layout, family]);
  if (layout.family !== family || !layout.model) {
    return null;
  }
  return loading ? (
    <LoadingWorkspace key={family} model={layout.model} />
  ) : (
    <ContentEditorWorkspaceHostForFamily key={family} className={className} />
  );
});

/** The files are often known before the strings are, and then they show at once. */
const LoadingFilesPanel = observer(function LoadingFilesPanel() {
  const { page } = useContentEditorWorkspace();
  if (!page.showFileSidebar || page.files.length === 0) {
    return <ContentEditorIntelligencePanelSkeleton />;
  }
  return <ContentEditorViewOutlet id="files" />;
});

function renderLoadingPanel(tab: ContentEditorLayoutTab) {
  const view = getContentEditorView(tab.data.view);
  if (view.id === "files") return <LoadingFilesPanel />;
  if (view.id === "grid") return <ContentEditorSideBySidePanelSkeleton />;
  return view.kind === "surface" ? (
    <ContentEditorEditorPanelSkeleton />
  ) : (
    <ContentEditorIntelligencePanelSkeleton />
  );
}

/** Use the saved splits without mounting tools or writing layout changes before data arrives. */
function LoadingWorkspace({ model }: { model: ContentEditorLayoutModel }) {
  useMountedWorkspace();
  return (
    <Box inert aria-busy="true" height="full" minHeight="0" minWidth="0">
      <Workspace<TabData, TabsetData>
        id={WORKSPACE_ID + "-loading"}
        className="h-full min-h-0 min-w-0 overflow-hidden"
        defaultModel={model}
        classNames={CLASS_NAMES}
        tabsetMinWidth={SHARED_WORKSPACE_PROPS.tabsetMinWidth}
        tabsetMinHeight={SHARED_WORKSPACE_PROPS.tabsetMinHeight}
        lazyTabContent
        renderSeparator={renderSeparator}
        renderTab={(_tab, props) => (
          <div {...props}>
            <span className="size-4 rounded-sm bg-skeleton" />
          </div>
        )}
        renderTabContent={renderLoadingPanel}
      />
    </Box>
  );
}

/** Tells the layout which panels don't apply to the open file, so it tucks their areas. */
function useTuckUnavailableAreas() {
  const layout = useContentEditorWorkspace().layout;
  const { fileFamily, canEditSourceText, hasReferenceFiles } = useViewAvailabilityContext();
  useEffect(() => {
    const context = { fileFamily, canEditSourceText, hasReferenceFiles };
    layout.setUnavailableViews(
      CONTENT_EDITOR_VIEWS.filter((view) => !view.availableFor(context)).map((view) => view.id),
    );
  }, [layout, fileFamily, canEditSourceText, hasReferenceFiles]);
}

function useMountedWorkspace() {
  const layout = useContentEditorWorkspace().layout;
  // While the host is on screen, the files and Details toggles act on its sidebars.
  useLayoutEffect(() => {
    layout.setHostMounted(true);
    return () => layout.setHostMounted(false);
  }, [layout]);
}

function ContentEditorWorkspaceHostForFamily({ className }: { className?: string }): ReactNode {
  const intl = useIntl();
  const layout = useContentEditorWorkspace().layout;
  // The workspace is uncontrolled: it reads the model once, when it mounts.
  const [defaultModel] = useState<ContentEditorLayoutModel>(() => layout.model!);
  const workspaceRef = useWorkspaceRef<TabData, TabsetData>();
  const lockGuard = useContentEditorLayoutLockGuard();
  useMountedWorkspace();
  const popouts = usePopoutWindows<TabData, TabsetData>({
    workspaceRef,
    onOpen: syncPopoutRootAttributes,
  });

  useTuckUnavailableAreas();

  // Programmatic changes reach the workspace through `pendingModel`.
  useEffect(
    () =>
      reaction(
        () => layout.pendingModel,
        (model) => {
          if (model) {
            workspaceRef.current?.setModel(model);
          }
        },
        { fireImmediately: true },
      ),
    [layout, workspaceRef],
  );

  const onModelChanged = useCallback(
    (model: ContentEditorLayoutModel, meta: WorkspaceChangedMeta) =>
      layout.handleModelChanged(model, meta),
    [layout],
  );

  return (
    <ContentEditorWorkspacePopoutsContext value={popouts}>
      <ContentEditorDockedWorkspace
        {...SHARED_WORKSPACE_PROPS}
        dragGroup={popouts.popouts.length > 0 ? DRAG_GROUP : undefined}
        id={WORKSPACE_ID}
        role="region"
        aria-label={intl.formatMessage(messages.workspaceLabel)}
        className={cn("h-full min-h-0 min-w-0 flex-1 overflow-hidden", className)}
        defaultModel={defaultModel}
        workspaceRef={workspaceRef}
        onBeforeModelChange={lockGuard}
        onModelChanged={onModelChanged}
      />
      <ContentEditorLayoutToasts />
      <ContentEditorLayoutOnboarding />
      {popouts.render((props, popout) => (
        <ContentEditorPopoutWorkspace key={popout.id} popout={popout} {...props} />
      ))}
    </ContentEditorWorkspacePopoutsContext>
  );
}
