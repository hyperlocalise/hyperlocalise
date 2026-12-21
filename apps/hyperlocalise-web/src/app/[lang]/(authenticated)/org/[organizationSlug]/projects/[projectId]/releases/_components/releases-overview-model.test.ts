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
  EMPTY_DISTRIBUTION_FILTERS,
  buildReleaseActivity,
  distributionStatus,
  filterDistributions,
  hasActiveDistributionFilters,
  paginate,
  parseReleasesTab,
  truncateHash,
  type OtaDistributionView,
} from "./releases-overview-model";

function distribution(overrides: Partial<OtaDistributionView> = {}): OtaDistributionView {
  return {
    id: "dist_1",
    name: "Mobile JSON",
    publicHash: "abcdef0123456789abcdef0123456789",
    format: "json",
    branchName: "main",
    fileIds: ["file_1"],
    locales: ["fr-FR"],
    destinationId: null,
    destinationName: "Hyperlocalise CDN",
    manifestUrl: null,
    revokedAt: null,
    createdAt: "2026-12-01T00:00:00.000Z",
    latestRelease: null,
    ...overrides,
  };
}

describe("parseReleasesTab", () => {
  it("falls back to distributions for missing or unknown tabs", () => {
    expect(parseReleasesTab(null)).toBe("distributions");
    expect(parseReleasesTab("cdn")).toBe("distributions");
    expect(parseReleasesTab("flags")).toBe("flags");
  });
});

describe("distributionStatus", () => {
  it("derives status from revocation and the latest release", () => {
    expect(distributionStatus(distribution())).toBe("draft");
    expect(
      distributionStatus(
        distribution({ latestRelease: { releasedAt: "2026-12-02T00:00:00Z", status: "success" } }),
      ),
    ).toBe("live");
    expect(
      distributionStatus(
        distribution({ latestRelease: { releasedAt: "2026-12-02T00:00:00Z", status: "failed" } }),
      ),
    ).toBe("failed");
    expect(
      distributionStatus(
        distribution({
          revokedAt: "2026-12-03T00:00:00Z",
          latestRelease: { releasedAt: "2026-12-02T00:00:00Z", status: "success" },
        }),
      ),
    ).toBe("revoked");
  });
});

describe("filterDistributions", () => {
  const rows = [
    distribution({ id: "a", name: "Web", format: "json" }),
    distribution({ id: "b", name: "Android", format: "android_xml", branchName: "release" }),
    distribution({
      id: "c",
      name: "iOS",
      format: "ios_strings",
      revokedAt: "2026-12-03T00:00:00Z",
    }),
  ];

  it("matches the query against name, hash, branch and destination", () => {
    expect(filterDistributions(rows, { ...EMPTY_DISTRIBUTION_FILTERS, query: "RELEASE" })).toEqual([
      rows[1],
    ]);
    expect(
      filterDistributions(rows, { ...EMPTY_DISTRIBUTION_FILTERS, query: "abcdef01" }),
    ).toHaveLength(3);
  });

  it("combines status and format filters", () => {
    expect(
      filterDistributions(rows, { query: "", status: "revoked", format: "all" }).map(
        (row) => row.id,
      ),
    ).toEqual(["c"]);
    expect(
      filterDistributions(rows, { query: "", status: "draft", format: "android_xml" }).map(
        (row) => row.id,
      ),
    ).toEqual(["b"]);
    expect(filterDistributions(rows, { query: "", status: "live", format: "all" })).toEqual([]);
  });

  it("reports whether any filter is active", () => {
    expect(hasActiveDistributionFilters(EMPTY_DISTRIBUTION_FILTERS)).toBe(false);
    expect(hasActiveDistributionFilters({ ...EMPTY_DISTRIBUTION_FILTERS, query: "  " })).toBe(
      false,
    );
    expect(hasActiveDistributionFilters({ ...EMPTY_DISTRIBUTION_FILTERS, format: "json" })).toBe(
      true,
    );
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 45 }, (_, index) => index);

  it("returns the requested page and its range", () => {
    expect(paginate(items, 2, 20)).toMatchObject({
      items: items.slice(20, 40),
      page: 2,
      pageCount: 3,
      start: 21,
      end: 40,
      total: 45,
    });
  });

  it("clamps out-of-range pages", () => {
    expect(paginate(items, 9, 20).page).toBe(3);
    expect(paginate(items, 0, 20).page).toBe(1);
    expect(paginate([], 4, 20)).toMatchObject({
      items: [],
      page: 1,
      pageCount: 1,
      start: 0,
      end: 0,
    });
  });
});

describe("truncateHash", () => {
  it("keeps the start and end of long hashes", () => {
    expect(truncateHash("abcdef0123456789abcdef0123456789")).toBe("abcdef…6789");
  });

  it("leaves short values alone", () => {
    expect(truncateHash("abc123")).toBe("abc123");
  });
});

describe("buildReleaseActivity", () => {
  it("lists creation, latest release and revocation newest first", () => {
    const entries = buildReleaseActivity([
      distribution({
        id: "a",
        name: "Web",
        createdAt: "2026-12-01T00:00:00Z",
        latestRelease: { releasedAt: "2026-12-05T00:00:00Z", status: "success" },
      }),
      distribution({
        id: "b",
        name: "Android",
        createdAt: "2026-12-02T00:00:00Z",
        latestRelease: { releasedAt: "2026-12-03T00:00:00Z", status: "failed" },
        revokedAt: "2026-12-04T00:00:00Z",
      }),
    ]);

    expect(entries.map((entry) => [entry.distributionName, entry.kind])).toEqual([
      ["Web", "released"],
      ["Android", "revoked"],
      ["Android", "release_failed"],
      ["Android", "created"],
      ["Web", "created"],
    ]);
  });
});
