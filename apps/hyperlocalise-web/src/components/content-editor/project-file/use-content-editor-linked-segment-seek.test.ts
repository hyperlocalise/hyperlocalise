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

import {
  isLinkedSegmentListFiltered,
  nextLinkedSegmentSeekStep,
} from "./use-content-editor-linked-segment-seek";

const loaded = {
  ready: true,
  found: false,
  hasMore: false,
  filtered: false,
  clearedFilters: false,
  triedHidden: false,
};

describe("nextLinkedSegmentSeekStep", () => {
  it("waits while the list is loading", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, ready: false, found: true })).toBe("wait");
  });

  it("stops once the string is loaded", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, found: true, hasMore: true })).toBe("found");
  });

  it("reads the next page while the string is not loaded yet", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, hasMore: true, filtered: true })).toBe(
      "load_next",
    );
  });

  it("clears the link's filters once when the filtered list does not have the string", () => {
    expect(nextLinkedSegmentSeekStep({ ...loaded, filtered: true })).toBe("clear_filters");
    expect(nextLinkedSegmentSeekStep({ ...loaded, filtered: true, clearedFilters: true })).toBe(
      "show_hidden",
    );
  });

  it("looks among hidden strings once, then reports the string missing", () => {
    expect(nextLinkedSegmentSeekStep(loaded)).toBe("show_hidden");
    expect(
      nextLinkedSegmentSeekStep({
        ...loaded,
        filtered: true,
        clearedFilters: true,
        triedHidden: true,
      }),
    ).toBe("not_found");
  });
});

describe("isLinkedSegmentListFiltered", () => {
  it("counts a quick filter, a search, a qualifier and advanced fields", () => {
    expect(isLinkedSegmentListFiltered({ queueFilter: "reviewed", search: "" })).toBe(true);
    expect(isLinkedSegmentListFiltered({ queueFilter: "all", search: " cart " })).toBe(true);
    expect(
      isLinkedSegmentListFiltered({ queueFilter: "all", search: "", queueFilterQualifier: "mt" }),
    ).toBe(true);
    expect(
      isLinkedSegmentListFiltered({
        queueFilter: "all",
        search: "",
        queueAdvanced: { comments: "with" },
      }),
    ).toBe(true);
  });

  it("does not count a key job's scope, which a link keeps", () => {
    expect(isLinkedSegmentListFiltered({ queueFilter: "all", search: "  " })).toBe(false);
    expect(
      isLinkedSegmentListFiltered({
        queueFilter: "all",
        search: "",
        queueAdvanced: { jobId: "job_1" },
      }),
    ).toBe(false);
  });
});
