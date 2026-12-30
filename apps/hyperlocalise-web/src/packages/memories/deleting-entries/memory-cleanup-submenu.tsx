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
import { EraserIcon } from "@phosphor-icons/react";
import type { ReactElement } from "react";
import { FormattedMessage } from "react-intl";

import {
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu";

import { memoryCleanupSubmenuMessages as messages } from "./memory-cleanup-submenu.messages";

/** The entries that one clean up action deletes. */
export type MemoryCleanupKind = "rejected" | "sameAsSource";

/**
 * Clean up actions for a translation memory, as a submenu of its actions menu. A delete action is
 * for every entry of its kind, so ask before it runs.
 */
export function MemoryCleanupSubmenu({
  counts,
  canDelete,
  onReviewDrafts,
  differingTextsLink,
  orphansLink,
  onDelete,
}: {
  counts: Record<MemoryCleanupKind | "pending", number>;
  canDelete: boolean;
  /** Shows the drafts in the list of entries. */
  onReviewDrafts: () => void;
  /**
   * A link without content to the texts with different translations. Left out for people who can't
   * review. It has no count, because counting them reads the whole memory.
   */
  differingTextsLink?: ReactElement;
  /** A link without content to the entries whose text is gone. It has no count either. */
  orphansLink?: ReactElement;
  onDelete: (kind: MemoryCleanupKind, count: number) => void;
}) {
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <EraserIcon />
        <FormattedMessage {...messages.cleanupLabel} />
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent minWidth="sm">
        <DropdownMenuItem disabled={counts.pending === 0} onClick={onReviewDrafts}>
          <FormattedMessage {...messages.cleanupDrafts} values={{ count: counts.pending }} />
        </DropdownMenuItem>
        {differingTextsLink ? (
          <DropdownMenuItem render={differingTextsLink}>
            <FormattedMessage {...messages.cleanupDiffering} />
          </DropdownMenuItem>
        ) : null}
        {canDelete && orphansLink ? (
          <DropdownMenuItem render={orphansLink}>
            <FormattedMessage {...messages.cleanupOrphans} />
          </DropdownMenuItem>
        ) : null}
        {canDelete ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              variant="destructive"
              disabled={counts.rejected === 0}
              onClick={() => onDelete("rejected", counts.rejected)}
            >
              <FormattedMessage {...messages.cleanupRejected} values={{ count: counts.rejected }} />
            </DropdownMenuItem>
            <DropdownMenuItem
              variant="destructive"
              disabled={counts.sameAsSource === 0}
              onClick={() => onDelete("sameAsSource", counts.sameAsSource)}
            >
              <FormattedMessage
                {...messages.cleanupSameAsSource}
                values={{ count: counts.sameAsSource }}
              />
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  );
}
