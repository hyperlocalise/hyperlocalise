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
import { useEffect, useState } from "react";

import type { TaskLookup, TaskSearch } from "@/packages/reports/filtering-reports/task-names";

import { isRefusedRead, useReportTasks } from "./reports-queries";

const SEARCH_PAUSE_MS = 250;

/**
 * Searches tasks once typing pauses. Only the answer to what is typed now counts: until it comes
 * there are no tasks to pick, since earlier ones may be another search's or another project's.
 */
export function useTaskSearch({
  organizationSlug,
  projectId,
  chosenTitle,
  enabled,
}: {
  organizationSlug: string;
  projectId: string | null;
  /** A single picker's box shows the chosen task's title; that is not a search. */
  chosenTitle?: string;
  /** False until the tasks are first needed. */
  enabled?: boolean;
}): TaskSearch {
  const [draft, setDraft] = useState("");
  const [sent, setSent] = useState("");
  const typed = draft.trim() === chosenTitle?.trim() ? "" : draft.trim();
  useEffect(() => {
    const timeout = window.setTimeout(() => setSent(typed), SEARCH_PAUSE_MS);
    return () => window.clearTimeout(timeout);
  }, [typed]);
  // An emptied box goes back to the whole list at once, which was loaded before.
  const search = typed ? sent : "";
  const found = useReportTasks({ organizationSlug, projectId, search, enabled });
  const answered = search === typed && !found.isPlaceholderData;
  // As with a report's figures, a reload that fails keeps the tasks unless go-svc refused them.
  const failed =
    answered && found.isError && (found.data === undefined || isRefusedRead(found.error));
  const tasks = answered && !failed ? found.data : undefined;
  return {
    setDraft,
    tasks: tasks ?? [],
    loading: !failed && tasks === undefined,
    failed,
    retry: found.refetch,
  };
}

/** Looks up chosen tasks by id, wherever they are, to name them. */
export function useTaskLookup(organizationSlug: string, ids: string[]): TaskLookup {
  const chosen = useReportTasks({
    organizationSlug,
    projectId: null,
    ids,
    enabled: ids.length > 0,
  });
  return {
    tasks: chosen.data ?? [],
    isError: chosen.isError,
    isFetching: chosen.isFetching,
    retry: chosen.refetch,
  };
}
