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
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { buildJobsListHref } from "./jobs-list-url-state";
import { JobsPageStore } from "./jobs-page-store";

/** How long typing pauses before the search is written to the URL. */
const SEARCH_COMMIT_DELAY_MS = 250;

export function useJobsListUrlState(projectId?: string) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsKey = searchParams.toString();
  const searchParamsKeyRef = useRef(searchParamsKey);
  const [store] = useState(
    () => new JobsPageStore(projectId, new URLSearchParams(searchParamsKey)),
  );

  useEffect(() => {
    searchParamsKeyRef.current = searchParamsKey;
    store.applyUrl(new URLSearchParams(searchParamsKey));
    const href = buildJobsListHref(pathname, store.state, new URLSearchParams(searchParamsKey));
    const current = searchParamsKey ? `${pathname}?${searchParamsKey}` : pathname;
    if (href !== current) router.replace(href, { scroll: false });
  }, [pathname, router, searchParamsKey, store]);

  // MobX reactions, not effect dependencies: the React Compiler keeps reads of `store` that
  // depend only on its identity, so an effect listing `store.state.search` never runs again.
  useEffect(
    () =>
      reaction(
        () => store.state,
        (state) => {
          const currentKey = searchParamsKeyRef.current;
          const href = buildJobsListHref(pathname, state, new URLSearchParams(currentKey));
          const current = currentKey ? `${pathname}?${currentKey}` : pathname;
          if (href !== current) router.replace(href, { scroll: false });
        },
      ),
    [pathname, router, store],
  );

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
