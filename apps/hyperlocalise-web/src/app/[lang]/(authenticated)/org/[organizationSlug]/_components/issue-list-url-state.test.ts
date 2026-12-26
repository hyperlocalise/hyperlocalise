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
  buildIssueListHref,
  buildIssueListSearchParams,
  isIssueListFiltered,
  parseIssueListSearchParams,
} from "./issue-list-url-state";
import { clearIssueListFilters } from "@/packages/queries/tracking-queries/issue-list-state";
import { buildIssueDetailHref } from "./issue-detail/issue-detail-utils";

describe("issue-list-url-state", () => {
  it("parses and builds list filter search params", () => {
    const params = new URLSearchParams({
      view: "my_work",
      status: "open",
    });

    const state = parseIssueListSearchParams(params, { includeProject: true });
    expect(state.status).toBe("open");
    expect(state.view).toBe("my_work");

    const rebuilt = buildIssueListSearchParams(state, { includeProject: true });
    expect(rebuilt.get("status")).toBe("open");
    expect(rebuilt.get("view")).toBe("my_work");
  });

  it("tells a narrowed list from the default one", () => {
    const parse = (query: string) =>
      parseIssueListSearchParams(new URLSearchParams(query), { includeProject: true });

    expect(isIssueListFiltered(parse(""))).toBe(false);
    expect(isIssueListFiltered(parse("sort=priority"))).toBe(false);
    for (const query of ["view=my_work", "status=open", "search=cart", "projectId=p1"]) {
      expect(isIssueListFiltered(parse(query))).toBe(true);
    }
  });

  it("clears filters without preserving issue detail state", () => {
    const state = clearIssueListFilters({
      view: "qa_triage",
      status: "open",
      search: "checkout",
      sort: "status",
      sortDir: "asc",
    });

    expect(state.search).toBe("");
    expect(state.status).toBeUndefined();
    expect(buildIssueListHref("/org/acme/issues", state, { includeProject: true })).toBe(
      "/org/acme/issues?view=qa_triage",
    );
  });

  it("defaults missing sortDir from the sort field", () => {
    expect(parseIssueListSearchParams(new URLSearchParams({ sort: "updated_at" })).sortDir).toBe(
      "desc",
    );
    expect(parseIssueListSearchParams(new URLSearchParams({ sort: "created_at" })).sortDir).toBe(
      "desc",
    );
    expect(parseIssueListSearchParams(new URLSearchParams({ sort: "priority" })).sortDir).toBe(
      "asc",
    );
    expect(
      parseIssueListSearchParams(new URLSearchParams({ sort: "updated_at", sortDir: "asc" }))
        .sortDir,
    ).toBe("asc");
  });

  it("builds permanent issue detail hrefs", () => {
    expect(
      buildIssueDetailHref({
        organizationSlug: "acme",
        projectId: "project_website",
        issueId: "WEB-1",
      }),
    ).toBe("/org/acme/projects/project_website/issue-sheet/WEB-1");

    expect(
      buildIssueDetailHref({
        organizationSlug: "acme",
        issueId: "WEB-1",
        scope: "organization",
      }),
    ).toBe("/org/acme/issues/WEB-1");
  });
});
