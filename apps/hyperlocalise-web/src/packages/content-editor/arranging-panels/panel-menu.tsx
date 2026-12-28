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
  ArrowSquareOutIcon,
  CaretLineDownIcon,
  DotsThreeIcon,
  EyeSlashIcon,
} from "@phosphor-icons/react";
import type { ReactElement } from "react";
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

import { CONTENT_EDITOR_LAYOUT_SLOT_LABELS } from "./layout-labels";
import { contentEditorLayoutMessages as messages } from "./layout.messages";
import type { ContentEditorViewDefinition, ContentEditorViewSlot } from "./panels";
import type { ContentEditorLayoutEdgeSlot } from "./layout-slots";

const EDGE_SLOTS = [
  "left",
  "right",
  "top",
  "bottom",
] as const satisfies readonly ContentEditorLayoutEdgeSlot[];

/** A panel's ⋯ menu: Move to, Collapse and Hide, so moving a panel never needs dragging. */
export function ContentEditorPanelMenu({
  view,
  slot,
  pageLink,
  canMove,
  canCollapse,
  canHide,
  onMoveTo,
  onCollapse,
  onHide,
}: {
  view: ContentEditorViewDefinition;
  /** Where the panel is now. */
  slot: ContentEditorViewSlot | null;
  /** An empty link to the page that shows the same thing in full, if there is one. */
  pageLink?: ReactElement;
  /** False in a window of its own, whose panels aren't in the main layout. */
  canMove: boolean;
  canCollapse: boolean;
  canHide: boolean;
  onMoveTo: (slot: ContentEditorLayoutEdgeSlot) => void;
  onCollapse: () => void;
  onHide: () => void;
}) {
  const intl = useIntl();
  const label = intl.formatMessage(messages.panelMenu, { panel: intl.formatMessage(view.title) });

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
        {pageLink ? (
          <DropdownMenuItem render={pageLink}>
            <ArrowSquareOutIcon aria-hidden />
            <FormattedMessage
              {...messages.openPage}
              values={{ panel: intl.formatMessage(view.title) }}
            />
          </DropdownMenuItem>
        ) : null}
        {view.kind === "tool" ? (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger disabled={!canMove}>
              <ArrowsOutCardinalIcon aria-hidden />
              <FormattedMessage {...messages.moveTo} />
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent width="2xs">
              {EDGE_SLOTS.map((edge) => (
                <DropdownMenuItem
                  key={edge}
                  disabled={edge === slot}
                  onClick={() => onMoveTo(edge)}
                >
                  <FormattedMessage {...CONTENT_EDITOR_LAYOUT_SLOT_LABELS[edge]} />
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        ) : null}
        <DropdownMenuItem disabled={!canCollapse} onClick={onCollapse}>
          <CaretLineDownIcon aria-hidden />
          <FormattedMessage {...messages.collapse} />
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!canHide} onClick={onHide}>
          <EyeSlashIcon aria-hidden />
          <FormattedMessage {...messages.hide} />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
