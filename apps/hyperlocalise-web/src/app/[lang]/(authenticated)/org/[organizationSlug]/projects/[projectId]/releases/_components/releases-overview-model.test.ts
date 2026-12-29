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
  distributionLocationSearch,
  parseReleasesTab,
  readDistributionLocation,
  writeDistributionLocation,
} from "./releases-overview-model";

describe("parseReleasesTab", () => {
  it("falls back to distributions for missing or unknown tabs", () => {
    expect(parseReleasesTab(null)).toBe("distributions");
    expect(parseReleasesTab("cdn")).toBe("distributions");
    expect(parseReleasesTab("flags")).toBe("flags");
  });
});

describe("distribution location", () => {
  it.each([
    { distributionId: null, view: "overview", releaseId: null },
    { distributionId: "a", view: "overview", releaseId: null },
    { distributionId: "a", view: "history", releaseId: "r1" },
    { distributionId: "a", view: "mapping", releaseId: null },
    { distributionId: "a", view: "integration", releaseId: null },
  ] as const)("survives the URL: %o", (location) => {
    expect(
      readDistributionLocation(new URLSearchParams(distributionLocationSearch(location))),
    ).toEqual(location);
  });

  it.each(["history", "delivery"])("opens the page itself for an old link to %s", (view) => {
    expect(readDistributionLocation(new URLSearchParams({ distribution: "a", view }))).toEqual({
      distributionId: "a",
      view: "overview",
      releaseId: null,
    });
  });

  it("clears an open release and leaves other params alone", () => {
    const params = new URLSearchParams("tab=x&distribution=a&view=history&release=r1");
    writeDistributionLocation(params, { distributionId: "b", view: "overview", releaseId: null });
    expect(params.toString()).toBe("tab=x&distribution=b");
  });

  it("ignores a release without a distribution", () => {
    expect(readDistributionLocation(new URLSearchParams("view=history&release=r1"))).toEqual({
      distributionId: null,
      view: "overview",
      releaseId: null,
    });
  });
});
