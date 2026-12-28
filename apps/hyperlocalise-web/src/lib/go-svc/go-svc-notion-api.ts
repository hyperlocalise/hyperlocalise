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

import type { GoSvcRequestOptions } from "./go-svc-client.types";
import { orgPath, type GoSvcRequest } from "./go-svc-request";

export type NotionPageSummary = {
  id: string;
  title: string;
  url: string;
  /** An emoji. Null for pages with an image or no icon. */
  icon?: string | null;
  lastEditedAt: string;
};

export type NotionPagesPage = {
  pages: NotionPageSummary[];
  nextCursor: string | null;
};

/** Pages the person's Notion connection can read (`apps/go-svc/pipes-notion.go`). */
export class GoSvcNotionApi {
  constructor(private readonly request: GoSvcRequest) {}

  /**
   * `query` is part of a title or the link of a page. Without one, the latest edited come first.
   * The id of a database is that of its data source, which its rows are read by.
   */
  async listPages(
    organizationSlug: string,
    {
      query,
      cursor,
      kind = "page",
    }: { query?: string; cursor?: string; kind?: "page" | "database" } = {},
    options: GoSvcRequestOptions = {},
  ): Promise<NotionPagesPage> {
    const body = await this.request.json<{
      pages: NotionPageSummary[] | null;
      nextCursor?: string | null;
    }>(orgPath(organizationSlug, "pipes", "notion", "pages"), {
      ...options,
      query: { query: query || undefined, cursor, kind },
    });
    return { pages: body.pages ?? [], nextCursor: body.nextCursor || null };
  }
}
