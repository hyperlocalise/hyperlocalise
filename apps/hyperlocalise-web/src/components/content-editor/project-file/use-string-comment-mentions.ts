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
import { useMemo } from "react";

import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { MarkdownMentions } from "@/packages/documents/editing-markdown/mention-links";

/** Finds people in the project to mention in the comments of a string. */
export function useStringCommentMentions(
  organizationSlug: string,
  projectId: string,
): MarkdownMentions {
  const { client: goSvcClient } = useGoSvcClient();

  return useMemo<MarkdownMentions>(
    () => ({
      search: async (query) => {
        const body = await goSvcClient.inbox
          .mentions(organizationSlug, { q: query, projectId, limit: 5 })
          .catch(() => null);
        if (!body) {
          return { users: [], issues: [] };
        }
        return {
          users: body.mentionSuggestions.users.map((entry) => ({
            kind: "user" as const,
            id: `user:${entry.userId}`,
            userId: entry.userId,
            displayName: entry.displayName,
            email: entry.email,
            avatarUrl: entry.avatarUrl,
            isAgent: false,
          })),
          // String comments mention people only.
          issues: [],
        };
      },
    }),
    [goSvcClient, organizationSlug, projectId],
  );
}
