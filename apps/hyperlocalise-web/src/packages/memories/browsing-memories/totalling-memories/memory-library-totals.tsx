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

import { LoadError } from "@/components/ui/load-error";
import { Stat, StatGroup, StatGroupSkeleton } from "@/components/ui/stat";

import type { MemorySourceCounts } from "../memory-list";
import { memoryLibraryTotalsMessages as messages } from "./memory-library-totals.messages";

export type MemoryLibraryTotalsState = {
  data:
    | {
        memories: MemorySourceCounts;
        /** Leaves out the memories whose TMS reports no count, which `uncountedMemories` counts. */
        units: number;
        uncountedMemories: number;
        /** The projects that use at least one of the memories, each once. */
        projects: number;
      }
    | undefined;
  isLoading: boolean;
  isError: boolean;
  refetch?: () => void;
  /** The TMS did not list its memories, so the totals are those of the workspace only. */
  leavesOutProvider: boolean;
};

/** Sums up the whole library, whatever the filters show. */
export function MemoryLibraryTotals({
  totals,
  liveProviderName,
}: {
  totals: MemoryLibraryTotalsState;
  /** The TMS that is read live. It lists its memories without their projects. */
  liveProviderName: string | null;
}) {
  const intl = useIntl();
  if (totals.isLoading) return <StatGroupSkeleton count={3} details />;
  if (totals.isError || !totals.data) {
    return (
      <LoadError
        title={intl.formatMessage(messages.loadFailed)}
        onRetry={totals.refetch}
        size="compact"
      />
    );
  }

  const { memories, units, uncountedMemories, projects } = totals.data;
  return (
    <StatGroup>
      <Stat
        label={intl.formatMessage(messages.memories)}
        value={intl.formatNumber(memories.native + memories.external_tms)}
        detail={
          liveProviderName && totals.leavesOutProvider
            ? intl.formatMessage(messages.workspaceMemoriesOnly, { provider: liveProviderName })
            : liveProviderName || memories.external_tms > 0
              ? intl.formatMessage(messages.memoriesBySource, {
                  native: memories.native,
                  external: memories.external_tms,
                })
              : undefined
        }
      />
      <Stat
        label={intl.formatMessage(messages.units)}
        value={intl.formatNumber(units, { notation: "compact", maximumFractionDigits: 1 })}
        detail={
          uncountedMemories > 0
            ? intl.formatMessage(messages.uncountedMemories, { count: uncountedMemories })
            : undefined
        }
      />
      <Stat
        label={intl.formatMessage(messages.projects)}
        value={intl.formatNumber(projects)}
        detail={
          liveProviderName
            ? intl.formatMessage(messages.projectsWithoutProvider, { provider: liveProviderName })
            : undefined
        }
      />
    </StatGroup>
  );
}
