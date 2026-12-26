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
import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { rawHtmlCountsList, readRawHtmlCountsLists } from "./raw-html-counts.ts";

const lists = readRawHtmlCountsLists(path.resolve(import.meta.dirname, ".."));
const pages = "src/app/[lang]/(authenticated)/org/[organizationSlug]";

describe("raw HTML counts", () => {
  it("has a list for each area", () => {
    expect(rawHtmlCountsList("src/packages/jobs/tracking-jobs/job-row.tsx")).toBe(
      "packages-jobs.json",
    );
    expect(rawHtmlCountsList("src/components/reports/chart.tsx")).toBe("components-reports.json");
    expect(rawHtmlCountsList("src/components/brand.tsx")).toBe("components.json");
    expect(rawHtmlCountsList(`${pages}/inbox/_components/inbox-row.tsx`)).toBe(
      "organization-inbox.json",
    );
    expect(rawHtmlCountsList(`${pages}/_components/overview/card.tsx`)).toBe("organization.json");
    expect(rawHtmlCountsList(`${pages}/projects/[projectId]/files/file-row.tsx`)).toBe(
      "project-files.json",
    );
    expect(rawHtmlCountsList("src/app/auth/page.tsx")).toBe("other.json");
  });

  it("keeps each count in the list of its area, in order", () => {
    const misplaced = [...lists].flatMap(([list, counts]) =>
      Object.keys(counts)
        .filter((file) => rawHtmlCountsList(file) !== list)
        .map((file) => `${file} belongs in ${rawHtmlCountsList(file)}, not ${list}`),
    );
    expect(misplaced).toEqual([]);
    for (const counts of lists.values()) {
      expect(Object.keys(counts)).toEqual(Object.keys(counts).sort());
    }
  });
});
