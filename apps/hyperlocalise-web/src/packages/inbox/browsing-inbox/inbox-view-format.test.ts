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

import { DEFAULT_INBOX_LIST_FILTERS } from "./inbox-list-filters";
import { inboxViewFormat } from "./inbox-view-format";

describe("inboxViewFormat", () => {
  it("saves nothing for an unfiltered list, and reads back what it saved", () => {
    expect(inboxViewFormat.write(DEFAULT_INBOX_LIST_FILTERS)).toEqual({});
    const filters = { priority: "none", read: "unread", type: "queries" } as const;
    expect(inboxViewFormat.read(inboxViewFormat.write(filters))).toEqual(filters);
  });

  it("ignores values the list doesn't know", () => {
    expect(inboxViewFormat.read({ priority: "P9", read: 1, type: "fax", later: true })).toEqual(
      DEFAULT_INBOX_LIST_FILTERS,
    );
  });
});
