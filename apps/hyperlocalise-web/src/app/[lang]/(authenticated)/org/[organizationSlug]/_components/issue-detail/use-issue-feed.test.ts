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
import { describe, expect, it } from "vite-plus/test";

import { currentStatusSince } from "./use-issue-feed";

type Pages = Parameters<typeof currentStatusSince>[1];

const change = (nextStatus: string, createdAt: string) => ({
  kind: "activity",
  activity: { type: "status_changed", nextStatus, createdAt },
});
const pages = (items: unknown[], nextCursor: string | null = null) =>
  [{ items, nextCursor }] as unknown as Pages;

const issue = { status: "in_progress", createdAt: "2026-01-01T00:00:00Z" };

describe("when a query got its status", () => {
  it("is the latest change of status", () => {
    expect(
      currentStatusSince(
        issue,
        pages([
          change("in_progress", "2026-01-03T00:00:00Z"),
          change("open", "2026-01-02T00:00:00Z"),
        ]),
      ),
    ).toBe("2026-01-03T00:00:00Z");
  });

  it("is when the query was made, if the status never changed", () => {
    expect(currentStatusSince(issue, pages([]))).toBe(issue.createdAt);
  });

  it("is unknown while the activity is behind or not all loaded", () => {
    expect(currentStatusSince(issue, pages([], "more"))).toBeNull();
    expect(currentStatusSince(issue, pages([change("open", "2026-01-02T00:00:00Z")]))).toBeNull();
    expect(currentStatusSince(issue, [])).toBeNull();
  });
});
