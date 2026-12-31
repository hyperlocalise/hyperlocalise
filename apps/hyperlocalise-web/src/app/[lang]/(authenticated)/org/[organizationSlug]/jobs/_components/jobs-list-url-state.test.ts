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
  buildJobsListHref,
  jobsListViewFormat,
  clearJobsListFilters,
  parseJobsListSearchParams,
} from "./jobs-list-url-state";

describe("jobs-list-url-state", () => {
  it("parses and builds list filter search params", () => {
    const state = parseJobsListSearchParams(
      new URLSearchParams({
        status: "running",
        search: "homepage",
      }),
    );

    expect(state.status).toBe("running");
    expect(state.search).toBe("homepage");
    expect(buildJobsListHref("/org/acme/jobs", state)).toBe(
      "/org/acme/jobs?search=homepage&status=running",
    );
  });

  it("keeps the TMS tab and Available to me in the URL", () => {
    const state = parseJobsListSearchParams(new URLSearchParams("source=tms&available=1"));

    expect(state).toEqual({ search: "", status: "all", availableOnly: true, source: "tms" });
    expect(buildJobsListHref("/org/acme/jobs", state)).toBe(
      "/org/acme/jobs?available=1&source=tms",
    );
    expect(buildJobsListHref("/org/acme/jobs", { ...state, source: "native" })).toBe(
      "/org/acme/jobs?available=1",
    );
    expect(parseJobsListSearchParams(new URLSearchParams("source=other")).source).toBeUndefined();
  });

  it("keeps the source tab when filters are cleared", () => {
    expect(clearJobsListFilters({ search: "home", status: "failed", source: "tms" }).source).toBe(
      "tms",
    );
  });

  it("keeps languages, people, due dates and progress in the URL, without values the service refuses", () => {
    const userId = "0b9f7f3e-6f0f-4b86-9f57-0d6f6a4b1c11";
    const state = parseJobsListSearchParams(
      new URLSearchParams({
        language: "fr-FR,de-DE,fr-FR,<b>",
        assignee: `me,${userId},someone`,
        due: "today,soon,2026-06-01..2026-06-30,2026-07-01..",
        progress: "translating,halfway,done",
      }),
    );

    expect(state.plan).toEqual({
      locales: ["fr-FR", "de-DE"],
      assignees: ["me", userId],
      due: ["today", "2026-06-01..2026-06-30"],
      progress: ["translating", "done"],
    });
    const href = buildJobsListHref("/org/acme/jobs", state);
    expect(parseJobsListSearchParams(new URL(href, "https://app.test").searchParams)).toEqual(
      state,
    );
    expect(buildJobsListHref("/org/acme/jobs", clearJobsListFilters(state))).toBe("/org/acme/jobs");
    expect(parseJobsListSearchParams(new URLSearchParams("due=soon")).plan).toBeUndefined();
  });

  it("keeps a sort by a column in the URL, and in a saved view", () => {
    const state = parseJobsListSearchParams(new URLSearchParams("sort=-due"));
    expect(state.fieldSort).toEqual({ fieldId: "due", descending: true });
    expect(buildJobsListHref("/org/acme/jobs", state)).toBe("/org/acme/jobs?sort=-due");
    const { read, write } = jobsListViewFormat("workspace");
    expect(read(write(state))?.fieldSort).toEqual(state.fieldSort);
    expect(parseJobsListSearchParams(new URLSearchParams("sort=languages"))).not.toHaveProperty(
      "fieldSort",
    );
  });

  it("ignores unknown status values", () => {
    expect(parseJobsListSearchParams(new URLSearchParams({ status: "nope" })).status).toBe("all");
  });

  it("clears search and status without dropping the path", () => {
    const cleared = clearJobsListFilters({
      search: "checkout",
      status: "failed",
    });

    expect(cleared).toEqual({ search: "", status: "all", availableOnly: false });
    expect(buildJobsListHref("/org/acme/jobs", cleared)).toBe("/org/acme/jobs");
  });
});

describe("jobsListViewFormat", () => {
  it("saves the filters each list uses", () => {
    const state = {
      search: " home ",
      status: "failed",
      availableOnly: true,
      source: "tms",
      tab: "created",
    } as const;
    const filters = { search: "home", status: "failed" };
    expect(jobsListViewFormat("workspace").write(state)).toEqual({
      ...filters,
      available: "1",
      source: "tms",
    });
    expect(jobsListViewFormat("project").write(state)).toEqual({ ...filters, available: "1" });
    expect(jobsListViewFormat("personal").write(state)).toEqual({ ...filters, list: "created" });
  });

  it("saves languages, due dates and progress in every list, and people where the list has them", () => {
    const state = {
      search: "",
      status: "all",
      plan: { locales: ["fr-FR"], assignees: ["me"], due: ["today"], progress: ["to_review"] },
    } as const;
    const saved = { language: "fr-FR", due: "today", progress: "to_review" };
    expect(jobsListViewFormat("workspace").write(state)).toEqual({ ...saved, assignee: "me" });
    expect(jobsListViewFormat("personal").write(state)).toEqual(saved);
  });

  it("shows views of TMS jobs only in the workspace, and opens Assigned to me by default", () => {
    const tms = { source: "tms", status: "running" };
    expect(jobsListViewFormat("project").read(tms)).toBeNull();
    expect(jobsListViewFormat("workspace").read(tms)).toMatchObject(tms);
    expect(jobsListViewFormat("personal").read({ status: "failed" })?.tab).toBe("assigned");
    expect(jobsListViewFormat("workspace").read({ status: "gone" })?.status).toBe("all");
  });

  it("doesn't offer to save an open tab alone", () => {
    const { isWorthSaving } = jobsListViewFormat("workspace");
    expect(isWorthSaving?.({ source: "tms" })).toBe(false);
    expect(isWorthSaving?.({ source: "tms", search: "home" })).toBe(true);
  });
});
