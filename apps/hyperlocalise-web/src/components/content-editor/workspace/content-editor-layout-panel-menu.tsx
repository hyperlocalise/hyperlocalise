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

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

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
 * `tabsetId` is the tabset the panel is in, for its current slot.
 */
export const ContentEditorLayoutPanelMenu = observer(function ContentEditorLayoutPanelMenu({
  view,
  tabsetId,
  triggerClassName,
}: {
  view: ContentEditorViewDefinition;
  tabsetId: string;
  triggerClassName?: string;
}) {
  const intl = useIntl();
  const layout = useContentEditorWorkspace().layout;
  const panel = intl.formatMessage(view.title);
  const label = intl.formatMessage(messages.panelMenu, { panel });
  const slot = layout.slotOf(tabsetId);
  const tabset = layout.tabsetOf(tabsetId);
  const isTool = view.kind === "tool";
  const canCollapse = Boolean(tabset?.collapsible && !tabset.collapsed);
  const locked = layout.locked;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger aria-label={label} title={label} className={triggerClassName}>
        <DotsThreeIcon className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-52">
        {isTool ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={locked}>
              <ArrowsOutCardinalIcon aria-hidden />
              <FormattedMessage {...messages.moveTo} />
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent className="w-44">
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
          disabled={locked || !layout.canHide(view.id)}
          onClick={() => layout.hideView(view.id)}
        >
          <EyeSlashIcon aria-hidden />
          <FormattedMessage {...messages.hide} />
        </DropdownMenuItem>
        {locked ? (
          <>
            <DropdownMenuSeparator />
            <p className="px-2 py-1.5 text-xs text-muted-foreground">
              <FormattedMessage {...messages.lockedHint} />
            </p>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
});
