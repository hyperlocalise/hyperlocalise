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
export const DEFAULT_QA_STATUS_FILTER = "open";
import { reaction } from "mobx";
import { useEffect } from "react";

import type { QaSearchStore } from "../qa-search-store";

const SEARCH_DELAY_MS = 250;

/** Searches the findings once typing pauses, so not every letter asks the server. */
export function useQaSearchCommit(search: QaSearchStore) {
  useEffect(() => {
    let timeout: number | undefined;
    const dispose = reaction(
      () => search.draft,
      () => {
        window.clearTimeout(timeout);
        timeout = window.setTimeout(() => search.commit(), SEARCH_DELAY_MS);
      },
      // The search outlives the field, so finish one that was left before typing paused.
      { fireImmediately: true },
    );
    return () => {
      dispose();
      window.clearTimeout(timeout);
    };
  }, [search]);
}
