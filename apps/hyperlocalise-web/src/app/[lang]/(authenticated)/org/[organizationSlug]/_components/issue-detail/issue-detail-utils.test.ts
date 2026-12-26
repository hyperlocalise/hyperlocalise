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
// @vitest-environment happy-dom

import { describe, expect, it } from "vite-plus/test";

import {
  buildIssueCatHref,
  buildIssueDetailHref,
  buildIssueListHref,
  issueSheetApiPath,
  truncateIssueTitleForBreadcrumb,
} from "./issue-detail-utils";

describe("issue-detail-utils", () => {
  it("builds CAT hrefs only when source path and locale are present", () => {
    expect(
      buildIssueCatHref("acme", "project_website", {
        sourcePath: null,
        targetLocale: "fr-FR",
        segmentId: "seg_1",
      }),
    ).toBeNull();

    expect(
      buildIssueCatHref("acme", "project_website", {
        sourcePath: "src/messages.json",
        targetLocale: null,
        segmentId: "seg_1",
      }),
    ).toBeNull();

    expect(
      buildIssueCatHref("acme", "project_website", {
        sourcePath: "src/messages.json",
        targetLocale: "fr-FR",
        segmentId: null,
      }),
    ).toBe(
      "/org/acme/projects/project_website/files/content-editor?sourcePath=src%2Fmessages.json&locale=fr-FR",
    );

    expect(
      buildIssueCatHref("acme", "project/with spaces", {
        sourcePath: "src/messages.json",
        targetLocale: "fr-FR",
        segmentId: "seg_1",
      }),
    ).toBe(
      "/org/acme/projects/project%2Fwith%20spaces/files/content-editor?sourcePath=src%2Fmessages.json&locale=fr-FR&segment=seg_1",
    );
  });

  it("opens a query for all languages of its string in the project's first language", () => {
    const issue = { sourcePath: "app.json", targetLocale: null, segmentId: "seg_1" };
    const locales = ["de-DE", "fr-FR"];

    expect(buildIssueCatHref("acme", "website", { ...issue, key: "cta" }, locales)).toBe(
      "/org/acme/projects/website/files/content-editor?sourcePath=app.json&locale=de-DE&segment=seg_1",
    );
    expect(buildIssueCatHref("acme", "website", { ...issue, key: "cta" }, [])).toBeNull();
    // It is about the file, in no language in particular.
    expect(buildIssueCatHref("acme", "website", { ...issue, key: null }, locales)).toBeNull();
  });

  it("encodes permanent issue detail and API paths", () => {
    expect(
      buildIssueDetailHref({
        organizationSlug: "acme/team",
        projectId: "project/with spaces",
        issueId: "11111111-1111-4111-8111-111111111111",
      }),
    ).toBe(
      "/org/acme%2Fteam/projects/project%2Fwith%20spaces/issue-sheet/11111111-1111-4111-8111-111111111111",
    );

    expect(
      buildIssueDetailHref({
        organizationSlug: "acme/team",
        issueId: "WEB-1",
        scope: "organization",
      }),
    ).toBe("/org/acme%2Fteam/issues/WEB-1");

    expect(issueSheetApiPath("acme/team", "project/with spaces")).toBe(
      "/api/orgs/acme%2Fteam/projects/project%2Fwith%20spaces/issue-sheet",
    );

    expect(
      buildIssueListHref({
        organizationSlug: "acme/team",
        projectId: "project/with spaces",
      }),
    ).toBe("/org/acme%2Fteam/projects/project%2Fwith%20spaces/issue-sheet");

    expect(
      buildIssueListHref({
        organizationSlug: "acme/team",
        projectId: "project/with spaces",
        scope: "organization",
      }),
    ).toBe("/org/acme%2Fteam/issues");
  });

  it("truncates breadcrumb titles without cutting mid-ellipsis padding", () => {
    expect(truncateIssueTitleForBreadcrumb("  Short title  ")).toBe("Short title");
    expect(truncateIssueTitleForBreadcrumb("a".repeat(72))).toBe("a".repeat(72));

    const longTitle = `${"word ".repeat(20)}end`;
    const truncated = truncateIssueTitleForBreadcrumb(longTitle, 20);
    expect(truncated.endsWith("…")).toBe(true);
    expect(truncated.length).toBeLessThanOrEqual(20);
    expect(truncated.includes("  ")).toBe(false);
  });
});
