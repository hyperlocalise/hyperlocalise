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
  distributionStatus,
  EMPTY_DISTRIBUTION_FILTERS,
  filterDistributions,
  type Distribution,
  truncateHash,
} from "./distribution";

function distribution(overrides: Partial<Distribution> = {}): Distribution {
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

describe("truncateHash", () => {
  it("keeps the start and end of long hashes", () => {
    expect(truncateHash("abcdef0123456789abcdef0123456789")).toBe("abcdef…6789");
  });

  it("leaves short values alone", () => {
    expect(truncateHash("abc123")).toBe("abc123");
  });
});
