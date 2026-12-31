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
import { useMemo, type ReactNode } from "react";

import { SearchMatchProvider } from "@/components/ui/search-match";

import { stringSearchMatcher } from "./search-pattern";

/** Marks what the editor's search found in the list of strings inside it. */
export function StringSearchMatches({
  search,
  options,
  children,
}: {
  search: string;
  /** How the search matches, from the queue's filters. */
  options?: { wholeWord?: boolean; regex?: boolean };
  children: ReactNode;
}) {
  const { wholeWord, regex } = options ?? {};
  const matcher = useMemo(
    () => stringSearchMatcher(search, { wholeWord, regex }),
    [search, wholeWord, regex],
  );
  return <SearchMatchProvider matcher={matcher}>{children}</SearchMatchProvider>;
}
