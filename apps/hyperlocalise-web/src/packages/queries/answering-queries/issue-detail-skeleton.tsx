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
import { Box } from "@/components/ui/layout/box";
import { Skeleton } from "@/components/ui/skeleton";

/** A query while it loads: its text, and the side panel. */
export function IssueDetailSkeleton() {
  return (
    <div className="grid h-full min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] overflow-hidden md:grid-cols-[minmax(0,1fr)_20rem] md:grid-rows-none">
      <Box
        display="flex"
        minHeight="0"
        flexDirection="column"
        spacing="2u"
        overflow="scrollY"
        paddingX="3u"
        paddingY="2u"
      >
        <Skeleton height={8} width="2/3" />
        <Skeleton height={40} width="full" />
        <Skeleton height={24} width="full" />
      </Box>
      <aside className="flex min-h-0 flex-col gap-3 overflow-y-auto border-t border-border px-5 py-5 md:border-t-0 md:border-s">
        <Skeleton height={8} width="full" />
        <Skeleton height={7} width={24} align="end" />
        <Skeleton height={7} width={20} align="end" />
        <Skeleton height={7} width={28} align="end" />
        <Skeleton height={7} width={16} align="end" />
        <Box paddingTop="1u">
          <Skeleton height={7} width={24} align="end" />
        </Box>
      </aside>
    </div>
  );
}
