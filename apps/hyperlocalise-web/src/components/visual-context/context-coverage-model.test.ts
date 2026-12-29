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

import { parseAdvancedQueueFilter } from "@/lib/projects/content-editor/content-editor-advanced-queue-filter";

import { buildContextCoverageEditorHref, contextCoveragePercents } from "./context-coverage-model";

function filterOf(href: string) {
  const url = new URL(href, "https://app.test");
  return {
    path: url.pathname,
    sourcePath: url.searchParams.get("sourcePath"),
    branch: url.searchParams.get("branch"),
    filter: parseAdvancedQueueFilter(url.searchParams.get("queueAdvanced")),
  };
}

describe("contextCoveragePercents", () => {
  it("rounds covered down so an almost full project never reads 100%", () => {
    expect(
      contextCoveragePercents({
        totalStrings: 1000,
        coveredStrings: 999,
        pendingStrings: 0,
        uncoveredStrings: 1,
      }),
    ).toEqual({ covered: 99, pending: 0 });
    expect(
      contextCoveragePercents({
        totalStrings: 3,
        coveredStrings: 1,
        pendingStrings: 1,
        uncoveredStrings: 1,
      }),
    ).toEqual({ covered: 33, pending: 33 });
    expect(
      contextCoveragePercents({
        totalStrings: 0,
        coveredStrings: 0,
        pendingStrings: 0,
        uncoveredStrings: 0,
      }),
    ).toEqual({ covered: 0, pending: 0 });
  });
});

describe("buildContextCoverageEditorHref", () => {
  it("opens the editor on one coverage state, file and branch", () => {
    expect(
      filterOf(
        buildContextCoverageEditorHref({
          organizationSlug: "acme",
          projectId: "project_1",
          branch: "release",
          state: "without",
          sourcePath: "locales/a.json",
        }),
      ),
    ).toEqual({
      path: "/org/acme/projects/project_1/strings",
      sourcePath: "locales/a.json",
      branch: "release",
      filter: { screenshots: "without" },
    });
    expect(
      filterOf(
        buildContextCoverageEditorHref({
          organizationSlug: "acme",
          projectId: "project_1",
          branch: "main",
          state: "auto_only",
        }),
      ),
    ).toEqual({
      path: "/org/acme/projects/project_1/strings",
      sourcePath: null,
      branch: null,
      filter: { screenshots: "auto_only" },
    });
  });
});
