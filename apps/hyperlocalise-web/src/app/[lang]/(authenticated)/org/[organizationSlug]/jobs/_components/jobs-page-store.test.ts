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

import { afterEach, describe, expect, it } from "vite-plus/test";

import { JobsPageStore } from "./jobs-page-store";
import { writeJobsViewMode } from "./jobs-view-helpers";

describe("JobsPageStore", () => {
  afterEach(() => window.localStorage.clear());

  it("preserves a Row filter on restore and clears it when switching to Board", () => {
    writeJobsViewMode("row");
    const store = new JobsPageStore(
      "project_website",
      new URLSearchParams("status=failed&search=home"),
    );

    store.restoreViewMode();
    expect(store.viewMode).toBe("row");
    expect(store.statusFilter).toBe("failed");

    store.selectViewMode("kanban");
    expect(store.statusFilter).toBe("all");
    expect(store.showStatusFilter).toBe(false);
    expect(store.state.search).toBe("home");
  });

  it("clears a filtered Board URL on restore and on later navigation", () => {
    writeJobsViewMode("kanban");
    const store = new JobsPageStore("project_website", new URLSearchParams("status=failed"));

    expect(store.showStatusFilter).toBe(true);
    store.restoreViewMode();
    expect(store.statusFilter).toBe("all");

    store.applyUrl(new URLSearchParams("status=running&search=pricing"));
    expect(store.statusFilter).toBe("all");
    expect(store.searchDraft).toBe("pricing");
  });

  it("opens a saved view with a status as a list, and one without on the board", () => {
    writeJobsViewMode("kanban");
    const store = new JobsPageStore("project_website", new URLSearchParams());
    store.restoreViewMode();

    store.openView({ search: "home", status: "all" });
    expect(store.viewMode).toBe("kanban");
    expect(store.searchDraft).toBe("home");

    store.openView({ search: "", status: "failed" });
    expect(store.viewMode).toBe("row");
    // The address changes after the state, and must not take the status off again.
    store.applyUrl(new URLSearchParams("status=failed"));
    expect(store.shownState).toEqual({ search: "", status: "failed" });
  });

  it("sorts the list by a column, and opens the table only for a sort by a field", () => {
    const store = new JobsPageStore("project_website", new URLSearchParams("sort=-due"));
    expect(store.listSort).toEqual({ columnId: "due", descending: true });
    store.setListSort(null);
    expect(store.state.fieldSort).toBeUndefined();

    store.openView({
      search: "",
      status: "all",
      fieldSort: { fieldId: "name", descending: false },
    });
    expect(store.viewMode).toBe("row");

    const fieldId = "0f6b6c3e-4d1a-4c3b-9a55-1f2e3d4c5b6a";
    store.openView({ search: "", status: "all", fieldSort: { fieldId, descending: false } });
    expect(store.viewMode).toBe("table");
    expect(store.listSort).toBeNull();
  });

  it("tracks create-job dialog chrome", () => {
    const store = new JobsPageStore(undefined, new URLSearchParams());
    expect(store.createJobOpen).toBe(false);

    store.setCreateJobOpen(true);
    expect(store.createJobOpen).toBe(true);

    store.setCreateJobOpen(false);
    expect(store.createJobOpen).toBe(false);
  });

  it("keeps ticked jobs for bulk actions and drops ones no longer shown", () => {
    const store = new JobsPageStore(undefined, new URLSearchParams());

    store.toggleJobSelected("job_a");
    store.setJobsSelected(["job_b", "job_c", "job_a"], true);
    expect(store.selectedJobIds).toEqual(["job_a", "job_b", "job_c"]);
    expect(store.selectedCount).toBe(3);
    expect(store.isJobSelected("job_b")).toBe(true);

    store.toggleJobSelected("job_b");
    expect(store.isJobSelected("job_b")).toBe(false);

    store.retainSelectedJobs(["job_c", "job_d"]);
    expect(store.selectedJobIds).toEqual(["job_c"]);

    store.clearSelectedJobs();
    expect(store.selectedCount).toBe(0);
  });
});
