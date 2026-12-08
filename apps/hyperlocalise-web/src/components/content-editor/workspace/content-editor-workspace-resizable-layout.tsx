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
import type { ReactNode } from "react";
import { useDefaultLayout } from "react-resizable-panels";
import { useIntl } from "react-intl";

import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { cn } from "@/lib/primitives/cn";

import { contentEditorWorkspaceViewMessages } from "./content-editor-workspace.messages";
import {
  CAT_DETAILS_RAIL_COLLAPSED_SIZE,
  CAT_DETAILS_RAIL_WIDTH_PX,
  CAT_PANEL_COLLAPSED_SIZE,
  useContentEditorCollapsiblePanel,
} from "./use-content-editor-collapsible-panel";

export const CAT_COMFORTABLE_LAYOUT_ID = "content-editor-workspace-comfortable";
export const CAT_SIDE_BY_SIDE_LAYOUT_ID = "content-editor-workspace-side-by-side";

const COMFORTABLE_PANEL_IDS = ["queue", "editor", "intelligence"] as const;
const SIDE_BY_SIDE_PANEL_IDS = ["editor", "intelligence"] as const;

const QUEUE_DEFAULT_SIZE = "20rem";
const QUEUE_MIN_SIZE = "14rem";
const QUEUE_MAX_SIZE = "36rem";
const EDITOR_MIN_SIZE = "24rem";
const INTELLIGENCE_DEFAULT_SIZE = "22rem";
// Below this the Details cards cut their titles to a few letters.
const INTELLIGENCE_MIN_SIZE = "18rem";
const INTELLIGENCE_MAX_SIZE = "40rem";

function ContentEditorResizablePane({ children, inert }: { children: ReactNode; inert?: boolean }) {
  return (
    <div
      className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden"
      inert={inert ? true : undefined}
    >
      {children}
    </div>
  );
}

export function ContentEditorComfortableResizableLayout({
  queue,
  editor,
  intelligence,
  intelligenceCollapsed,
  onIntelligenceCollapsedChange,
  className,
}: {
  queue: ReactNode;
  editor: ReactNode;
  intelligence: ReactNode;
  intelligenceCollapsed?: boolean;
  onIntelligenceCollapsedChange?: (collapsed: boolean) => void;
  className?: string;
}) {
  const intl = useIntl();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: CAT_COMFORTABLE_LAYOUT_ID,
    panelIds: [...COMFORTABLE_PANEL_IDS],
    onlySaveAfterUserInteractions: true,
  });
  const intelligencePanel = useContentEditorCollapsiblePanel({
    collapsed: intelligenceCollapsed,
    onCollapsedChange: onIntelligenceCollapsedChange,
  });

  return (
    <ResizablePanelGroup
      id={CAT_COMFORTABLE_LAYOUT_ID}
      orientation="horizontal"
      className={cn("h-full min-h-0 min-w-0 flex-1 overflow-hidden", className)}
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
    >
      <ResizablePanel
        id="queue"
        defaultSize={QUEUE_DEFAULT_SIZE}
        minSize={QUEUE_MIN_SIZE}
        maxSize={QUEUE_MAX_SIZE}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        <ContentEditorResizablePane>{queue}</ContentEditorResizablePane>
      </ResizablePanel>
      <ResizableHandle
        withHandle
        aria-label={intl.formatMessage(contentEditorWorkspaceViewMessages.resizeQueuePanel)}
      />
      <ResizablePanel
        id="editor"
        minSize={EDITOR_MIN_SIZE}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        <ContentEditorResizablePane>{editor}</ContentEditorResizablePane>
      </ResizablePanel>
      <ResizableHandle
        withHandle
        aria-label={intl.formatMessage(contentEditorWorkspaceViewMessages.resizeIntelligencePanel)}
      />
      <ResizablePanel
        id="intelligence"
        defaultSize={INTELLIGENCE_DEFAULT_SIZE}
        minSize={INTELLIGENCE_MIN_SIZE}
        maxSize={INTELLIGENCE_MAX_SIZE}
        collapsible
        collapsedSize={CAT_PANEL_COLLAPSED_SIZE}
        panelRef={intelligencePanel.panelRef}
        onResize={intelligencePanel.onResize}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        <ContentEditorResizablePane inert={intelligenceCollapsed}>
          {intelligence}
        </ContentEditorResizablePane>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

export function ContentEditorSideBySideResizableLayout({
  editor,
  intelligence,
  intelligenceCollapsed,
  onIntelligenceCollapsedChange,
  className,
}: {
  editor: ReactNode;
  intelligence: ReactNode;
  intelligenceCollapsed?: boolean;
  onIntelligenceCollapsedChange?: (collapsed: boolean) => void;
  className?: string;
}) {
  const intl = useIntl();
  const { defaultLayout, onLayoutChanged } = useDefaultLayout({
    id: CAT_SIDE_BY_SIDE_LAYOUT_ID,
    panelIds: [...SIDE_BY_SIDE_PANEL_IDS],
    onlySaveAfterUserInteractions: true,
  });
  // The Details panel keeps its icon rail on screen when collapsed.
  const intelligencePanel = useContentEditorCollapsiblePanel({
    collapsed: intelligenceCollapsed,
    onCollapsedChange: onIntelligenceCollapsedChange,
    collapsedSizePx: CAT_DETAILS_RAIL_WIDTH_PX,
  });

  return (
    <ResizablePanelGroup
      id={CAT_SIDE_BY_SIDE_LAYOUT_ID}
      orientation="horizontal"
      className={cn("h-full min-h-0 min-w-0 overflow-hidden", className)}
      defaultLayout={defaultLayout}
      onLayoutChanged={onLayoutChanged}
    >
      <ResizablePanel
        id="editor"
        minSize={EDITOR_MIN_SIZE}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        <ContentEditorResizablePane>{editor}</ContentEditorResizablePane>
      </ResizablePanel>
      <ResizableHandle
        withHandle
        aria-label={intl.formatMessage(contentEditorWorkspaceViewMessages.resizeIntelligencePanel)}
      />
      <ResizablePanel
        id="intelligence"
        defaultSize={INTELLIGENCE_DEFAULT_SIZE}
        minSize={INTELLIGENCE_MIN_SIZE}
        maxSize={INTELLIGENCE_MAX_SIZE}
        collapsible
        collapsedSize={CAT_DETAILS_RAIL_COLLAPSED_SIZE}
        panelRef={intelligencePanel.panelRef}
        onResize={intelligencePanel.onResize}
        className="min-h-0 min-w-0 overflow-hidden"
      >
        <ContentEditorResizablePane>{intelligence}</ContentEditorResizablePane>
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}
