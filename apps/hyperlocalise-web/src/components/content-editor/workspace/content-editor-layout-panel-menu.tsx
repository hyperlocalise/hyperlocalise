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
  ArrowsOutCardinalIcon,
  CaretLineDownIcon,
  DotsThreeIcon,
  EyeSlashIcon,
} from "@phosphor-icons/react";
import { observer } from "mobx-react-lite";
import { FormattedMessage, useIntl } from "react-intl";

import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

import { CONTENT_EDITOR_LAYOUT_SLOT_LABELS } from "./content-editor-layout-labels";
import { contentEditorLayoutMessages as messages } from "./content-editor-layout.messages";
import { useContentEditorWorkspace } from "./content-editor-workspace-context";
import type { ContentEditorViewDefinition } from "./views/content-editor-view-registry";
import type { ContentEditorLayoutEdgeSlot } from "./views/content-editor-workspace-layout-slots";

const EDGE_SLOTS = [
  "left",
  "right",
  "top",
  "bottom",
] as const satisfies readonly ContentEditorLayoutEdgeSlot[];

/**
 * A panel's ⋯ menu: Move to, Collapse and Hide, so moving a panel never needs dragging.
 * `tabsetId` is the tabset the panel is in, for its current slot. Lock layout doesn't
 * apply here: it stops accidental drags and closes, and a menu choice isn't accidental.
 */
export const ContentEditorLayoutPanelMenu = observer(function ContentEditorLayoutPanelMenu({
  view,
  tabsetId,
}: {
  view: ContentEditorViewDefinition;
  tabsetId: string;
}) {
  const intl = useIntl();
  const layout = useContentEditorWorkspace().layout;
  const panel = intl.formatMessage(view.title);
  const label = intl.formatMessage(messages.panelMenu, { panel });
  const slot = layout.slotOf(tabsetId);
  const tabset = layout.tabsetOf(tabsetId);
  const isTool = view.kind === "tool";
  const canCollapse = Boolean(tabset?.collapsible && !tabset.collapsed);
  // A popout window's panels aren't in the main layout, so they can't move from here.
  const inMainWindow = Boolean(tabset);

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger
          render={
            <DropdownMenuTrigger
              render={
                <Button type="button" variant="quiet" size="icon-compact" aria-label={label} />
              }
            />
          }
        >
          <DotsThreeIcon className="size-4" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{label}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" width="xs">
        {isTool ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!inMainWindow}>
              <ArrowsOutCardinalIcon aria-hidden />
              <FormattedMessage {...messages.moveTo} />
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent width="2xs">
              {EDGE_SLOTS.map((edge) => (
                <DropdownMenuItem
                  key={edge}
                  disabled={edge === slot}
                  onClick={() => layout.moveViewToSlot(view.id, edge)}
                >
                  <FormattedMessage {...CONTENT_EDITOR_LAYOUT_SLOT_LABELS[edge]} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        <DropdownMenuItem disabled={!canCollapse} onClick={() => layout.collapseView(view.id)}>
          <CaretLineDownIcon aria-hidden />
          <FormattedMessage {...messages.collapse} />
        </DropdownMenuItem>
        <DropdownMenuItem
          disabled={!inMainWindow || !layout.canHide(view.id)}
          onClick={() => layout.hideView(view.id)}
        >
          <EyeSlashIcon aria-hidden />
          <FormattedMessage {...messages.hide} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
