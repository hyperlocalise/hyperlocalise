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
  CheckCircleIcon,
  EyeIcon,
  type Icon,
  PencilSimpleIcon,
  FloppyDiskIcon,
  WarningCircleIcon,
  XCircleIcon,
} from "@phosphor-icons/react";

import { cn } from "@/lib/primitives/cn";

import type { CellStatus } from "./content-editor-multilingual-cell-status";

/** Each status has its own shape, so it can be told apart without the color. */
const STATUS_ICONS: Record<CellStatus, { icon: Icon; className: string } | null> = {
  approved: { icon: CheckCircleIcon, className: "text-success" },
  needs_review: { icon: EyeIcon, className: "text-warning" },
  draft: { icon: PencilSimpleIcon, className: "text-muted-foreground" },
  rejected: { icon: XCircleIcon, className: "text-destructive" },
  unsaved: { icon: FloppyDiskIcon, className: "text-category-3" },
  error: { icon: WarningCircleIcon, className: "text-destructive" },
  missing: null,
};

/** Decorative: the cell or the legend says the status in words. */
export function ContentEditorMultilingualStatusIcon({
  status,
  className,
}: {
  status: CellStatus;
  className?: string;
}) {
  const shown = STATUS_ICONS[status];
  if (!shown) return null;
  return (
    <shown.icon
      aria-hidden
      weight="fill"
      className={cn("size-4 shrink-0", shown.className, className)}
    />
  );
}
