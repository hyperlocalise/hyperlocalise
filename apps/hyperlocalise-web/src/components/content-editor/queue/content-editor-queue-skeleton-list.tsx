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

import { List } from "@/components/ui/list";
import { Box } from "@/components/ui/layout/box";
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
      <List
        spacing="1u"
        aria-busy="true"
        aria-label={intl.formatMessage(contentEditorQueuePanelMessages.loadingSegmentsAria)}
      >
        {Array.from({ length: rowCount }, (_, index) => (
          <li
            key={`content-editor-queue-skeleton-${index}`}
            className="flex min-h-(--editor-item-min-h) items-start gap-3 rounded-lg px-2 py-(--editor-item-py)"
          >
            <Box flexSize="fixed" paddingTop="0.25u">
              <Skeleton shape="tile" size={4} />
            </Box>
            <Box flexSize="fixed" paddingTop="0.25u">
              <Skeleton shape="tile" height={4} width={5} />
            </Box>
            <Box minWidth="0" flexSize="grow" display="flex" flexDirection="column" spacing="1u">
              <Skeleton shape="round" height={4} width="full" />
              <Skeleton shape="round" height={4} width="4/5" />
              <Skeleton shape="round" height={3} width="2/5" />
            </Box>
            <Box flexSize="fixed" paddingTop="0.5u">
              <Skeleton shape="round" size={2} />
            </Box>
          </li>
        ))}
      </List>
    </div>
  );
}
