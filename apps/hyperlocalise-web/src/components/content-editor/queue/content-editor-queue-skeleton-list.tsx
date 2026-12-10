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
import { useIntl } from "react-intl";

import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/primitives/cn";

import { contentEditorQueuePanelMessages } from "@/components/content-editor/shared/content-editor.messages";

const DEFAULT_SKELETON_ROWS = 8;

export function ContentEditorQueueSkeletonList({
  rowCount = DEFAULT_SKELETON_ROWS,
  className,
}: {
  rowCount?: number;
  className?: string;
}) {
  const intl = useIntl();

  return (
    <div
      className={cn(
        "min-h-0 flex-1 overflow-hidden px-(--editor-panel-px) pb-(--editor-panel-py)",
        className,
      )}
    >
      <ul
        className="space-y-2"
        aria-busy="true"
        aria-label={intl.formatMessage(contentEditorQueuePanelMessages.loadingSegmentsAria)}
      >
        {Array.from({ length: rowCount }, (_, index) => (
          <li
            key={`content-editor-queue-skeleton-${index}`}
            className="flex min-h-(--editor-item-min-h) items-start gap-3 rounded-lg px-2 py-(--editor-item-py)"
          >
            <Skeleton className="mt-0.5 size-4 shrink-0 rounded bg-skeleton" />
            <Skeleton className="mt-0.5 h-4 w-5 shrink-0 rounded bg-skeleton" />
            <div className="min-w-0 flex-1 space-y-2">
              <Skeleton className="h-4 w-full rounded-full bg-skeleton" />
              <Skeleton className="h-4 w-4/5 rounded-full bg-skeleton" />
              <Skeleton className="h-3 w-2/5 rounded-full bg-skeleton" />
            </div>
            <Skeleton className="mt-1 size-2 shrink-0 rounded-full bg-skeleton" />
          </li>
        ))}
      </ul>
    </div>
  );
}
