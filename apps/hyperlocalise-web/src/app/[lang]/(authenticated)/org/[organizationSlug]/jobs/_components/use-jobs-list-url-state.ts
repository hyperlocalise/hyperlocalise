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
import { reaction } from "mobx";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { buildJobsListHref, type JobsListUrlState } from "./jobs-list-url-state";
import { JobsPageStore } from "./jobs-page-store";

/** How long typing pauses before the search is written to the URL. */
const SEARCH_COMMIT_DELAY_MS = 250;

/**
 * The query the address bar shows now. `history.replaceState` changes it at once, and
 * `useSearchParams` catches up later in a transition.
 */
function liveSearchKey() {
  return new URLSearchParams(window.location.search).toString();
}

/**
 * Writes the list's filters to the address bar, keeping its other params. `replaceState`, not
 * `router.replace`: it changes the URL at once, so a second change before the first lands
 * compares with what the address bar really shows, and it does not ask the server for the page.
 */
function writeListUrl(state: JobsListUrlState) {
  const { pathname, search } = window.location;
  const href = buildJobsListHref(pathname, state, new URLSearchParams(search));
  if (href !== `${pathname}${search}`) window.history.replaceState(null, "", href);
}

export function useJobsListUrlState(projectId?: string) {
  const searchParamsKey = useSearchParams().toString();
  const [store] = useState(
    () => new JobsPageStore(projectId, new URLSearchParams(searchParamsKey)),
  );

  useEffect(() => {
    // An older URL the router is still catching up with: the address bar already moved on.
    if (searchParamsKey !== liveSearchKey()) return;
    store.applyUrl(new URLSearchParams(searchParamsKey));
    writeListUrl(store.state);
  }, [searchParamsKey, store]);

  // MobX reactions, not effect dependencies: the React Compiler keeps reads of `store` that
  // depend only on its identity, so an effect listing `store.state.search` never runs again.
  useEffect(() => reaction(() => store.state, writeListUrl), [store]);

  useEffect(() => {
    let timeout: number | undefined;
    const dispose = reaction(
      () => store.searchDraft,
      () => {
        window.clearTimeout(timeout);
        timeout = window.setTimeout(() => store.commitSearchDraft(), SEARCH_COMMIT_DELAY_MS);
      },
    );
    return () => {
      dispose();
      window.clearTimeout(timeout);
    };
  }, [store]);

  // After the reactions: restoring Board clears the status, which must reach the URL.
  useEffect(() => {
    store.restoreViewMode();
  }, [store]);

  return store;
}
