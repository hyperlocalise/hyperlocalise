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
import { useState } from "react";

const HOUR_MS = 3_600_000;

/** How far back to look, in hours. */
const DATE_RANGE_HOURS: Record<string, number> = {
  "24h": 24,
  "7d": 7 * 24,
  "30d": 30 * 24,
  "90d": 90 * 24,
};

export type ActivityFilterField = "actor" | "type" | "date";
type ActivityFilterValues = Record<ActivityFilterField, string | null>;

const NO_FILTERS: ActivityFilterValues = { actor: null, type: null, date: null };

/** The search and filters above `GlossaryActivityFeed`, and what they ask the server for. */
export function useGlossaryActivityFilters() {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState(NO_FILTERS);
  // The start of the range is fixed when it is picked, so paging keeps one window.
  const [from, setFrom] = useState<string | null>(null);

  const query = {
    ...(search.trim() ? { search: search.trim() } : {}),
    ...(selected.actor ? { actorUserId: selected.actor } : {}),
    ...(selected.type ? { category: selected.type } : {}),
    ...(from ? { from } : {}),
  };
  return {
    search,
    setSearch,
    selected,
    setFilter: (field: ActivityFilterField, value: string | null) => {
      setSelected((current) => ({ ...current, [field]: value }));
      if (field === "date") {
        const hours = value ? DATE_RANGE_HOURS[value] : undefined;
        setFrom(hours ? new Date(Date.now() - hours * HOUR_MS).toISOString() : null);
      }
    },
    clear: ({ keepSearch = false } = {}) => {
      if (!keepSearch) setSearch("");
      setSelected(NO_FILTERS);
      setFrom(null);
    },
    query,
    hasFilters: Object.keys(query).length > 0,
    /** Whether anything other than the search narrows the list. */
    hasOtherFilters: Object.keys(query).some((key) => key !== "search"),
  };
}

export type GlossaryActivityFilters = ReturnType<typeof useGlossaryActivityFilters>;
