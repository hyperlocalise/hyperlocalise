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
import { FilesPageLink } from "@/components/app-shell/files-and-editor-transition";
import { observer } from "mobx-react-lite";

import { ContentEditorPanelMenu } from "@/packages/content-editor/arranging-panels/panel-menu";
import type { ContentEditorViewDefinition } from "@/packages/content-editor/arranging-panels/panels";

import { useContentEditorWorkspace } from "./content-editor-workspace-context";

/**
 * A panel's ⋯ menu, acting on the layout. `tabsetId` is the tabset the panel is in, for its
 * current slot. Lock layout doesn't apply here: it stops accidental drags and closes, and a
 * menu choice isn't accidental.
 */
export const ContentEditorLayoutPanelMenu = observer(function ContentEditorLayoutPanelMenu({
  view,
  tabsetId,
}: {
  view: ContentEditorViewDefinition;
  tabsetId: string;
}) {
  const { layout, viewInputs } = useContentEditorWorkspace();
  const filesHref = viewInputs.pageActions?.filesHref;
  const tabset = layout.tabsetOf(tabsetId);
  // A popout window's panels aren't in the main layout, so they can't move from here.
  const inMainWindow = Boolean(tabset);

  return (
    <ContentEditorPanelMenu
      view={view}
      slot={layout.slotOf(tabsetId)}
      pageLink={view.id === "files" && filesHref ? <FilesPageLink href={filesHref} /> : undefined}
      canMove={inMainWindow}
      canCollapse={Boolean(tabset?.collapsible && !tabset.collapsed)}
      canHide={inMainWindow && layout.canHide(view.id)}
      onMoveTo={(slot) => layout.moveViewToSlot(view.id, slot)}
      onCollapse={() => layout.collapseView(view.id)}
      onHide={() => layout.hideView(view.id)}
    />
  );
});
