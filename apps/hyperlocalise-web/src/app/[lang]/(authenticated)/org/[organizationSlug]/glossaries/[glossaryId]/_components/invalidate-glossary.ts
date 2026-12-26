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
import type { QueryClient } from "@tanstack/react-query";

/** Every query a change to a glossary's terms, projects or settings can make stale. */
const GLOSSARY_QUERY_KEYS = [
  "glossary",
  "glossary-concepts",
  "glossary-concepts-page",
  "glossary-concept",
  "glossary-concept-terms-page",
  "glossary-proposals",
  "glossary-term-candidates",
  "glossary-ignored-terms",
  "glossary-projects",
  "glossary-history",
  "glossary-history-actors",
] as const;

export function invalidateGlossaryContents(
  queryClient: QueryClient,
  organizationSlug: string,
  glossaryId: string,
) {
  return Promise.all(
    GLOSSARY_QUERY_KEYS.map((key) =>
      queryClient.invalidateQueries({ queryKey: [key, organizationSlug, glossaryId] }),
    ),
  );
}
