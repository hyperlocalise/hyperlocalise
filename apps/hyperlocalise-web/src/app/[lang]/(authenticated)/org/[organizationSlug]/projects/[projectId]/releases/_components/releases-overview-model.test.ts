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
  dateRangeWindow,
  distributionLocationSearch,
  groupByDay,
  readDistributionLocation,
  writeDistributionLocation,
  distributionStatus,
  filterDistributions,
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

describe("distribution location", () => {
  it.each([
    { distributionId: null, view: "overview", releaseId: null },
    { distributionId: "a", view: "overview", releaseId: null },
    { distributionId: "a", view: "history", releaseId: null },
    { distributionId: "a", view: "history", releaseId: "r1" },
    { distributionId: "a", view: "delivery", releaseId: null },
    { distributionId: "a", view: "mapping", releaseId: null },
    { distributionId: "a", view: "integration", releaseId: null },
  ] as const)("survives the URL: %o", (location) => {
    expect(
      readDistributionLocation(new URLSearchParams(distributionLocationSearch(location))),
    ).toEqual(location);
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

describe("dateRangeWindow", () => {
  const day = (date: string, timeZone: string) =>
    dateRangeWindow({ from: date, to: date }, timeZone);

  it.each([
    ["UTC", "2026-12-20", "2026-12-20T00:00:00.000Z", "2026-12-21T00:00:00.000Z"],
    ["America/Los_Angeles", "2026-12-20", "2026-12-20T08:00:00.000Z", "2026-12-21T08:00:00.000Z"],
    ["Pacific/Kiritimati", "2026-12-20", "2026-12-19T10:00:00.000Z", "2026-12-20T10:00:00.000Z"],
    // Days with 23 and 25 hours.
    ["America/New_York", "2026-03-08", "2026-03-08T05:00:00.000Z", "2026-03-09T04:00:00.000Z"],
    ["America/New_York", "2026-11-01", "2026-11-01T04:00:00.000Z", "2026-11-02T05:00:00.000Z"],
    // Clocks went from 00:00 to 01:00, so this day had no midnight.
    ["America/Sao_Paulo", "2018-11-04", "2018-11-04T03:00:00.000Z", "2018-11-05T02:00:00.000Z"],
  ])("covers the whole day in %s on %s", (timeZone, date, from, to) => {
    expect(day(date, timeZone)).toEqual({ from, to });
  });

  it("leaves an empty side open", () => {
    expect(dateRangeWindow({ from: "", to: "" }, "UTC")).toEqual({
      from: undefined,
      to: undefined,
    });
  });
});

describe("groupByDay", () => {
  it("splits days in the given time zone and keeps the order", () => {
    const entries = [
      { at: "2026-12-20T14:30:00.000000Z" },
      { at: "2026-12-20T12:30:00.000000Z" },
      { at: "2026-12-20T01:00:00.000000Z" },
    ];
    expect(groupByDay(entries, "Australia/Sydney")).toEqual([
      { day: "2026-12-21", entries: [entries[0]] },
      { day: "2026-12-20", entries: [entries[1], entries[2]] },
    ]);
    expect(groupByDay(entries, "UTC")).toHaveLength(1);
  });
});
