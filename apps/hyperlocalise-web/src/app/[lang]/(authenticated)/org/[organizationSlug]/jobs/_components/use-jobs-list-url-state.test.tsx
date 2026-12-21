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

import { act, render, screen, waitFor } from "@testing-library/react";
import { observer } from "mobx-react-lite";
import { afterEach, describe, expect, it, vi } from "vite-plus/test";

import { writeJobsViewMode } from "./jobs-view-helpers";
import { useJobsListUrlState } from "./use-jobs-list-url-state";

const PROJECT_JOBS_PATH = "/org/acme/projects/project_website/jobs";
const WORKSPACE_JOBS_PATH = "/org/acme/jobs";

/** What `useSearchParams` reports: the address bar, or an older URL the router still shows. */
const router = vi.hoisted(() => ({ reportedSearch: null as string | null }));

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(router.reportedSearch ?? window.location.search),
}));

function openUrl(href: string) {
  window.history.replaceState(null, "", href);
}

function currentUrl() {
  return `${window.location.pathname}${window.location.search}`;
}

type Store = ReturnType<typeof useJobsListUrlState>;

const WorkspaceStoreProbe = observer(function WorkspaceStoreProbe({
  onStore,
}: {
  onStore: (store: Store) => void;
}) {
  const store = useJobsListUrlState();
  onStore(store);
  return <output data-testid="source">{store.jobSource}</output>;
});

const StoreProbe = observer(function StoreProbe() {
  const store = useJobsListUrlState("project_website");
  return <output data-testid="status">{store.statusFilter}</output>;
});

describe("useJobsListUrlState", () => {
  afterEach(() => {
    router.reportedSearch = null;
    openUrl("/");
    window.localStorage.clear();
  });

  it("replaces a filtered project URL when Board is restored", async () => {
    openUrl(`${PROJECT_JOBS_PATH}?status=failed&search=home&tab=jobs`);
    writeJobsViewMode("kanban");
    render(<StoreProbe />);

    await waitFor(() => expect(screen.getByTestId("status")).toHaveTextContent("all"));
    expect(currentUrl()).toBe(`${PROJECT_JOBS_PATH}?search=home&tab=jobs`);
  });

  it("writes Available to me and the TMS tab to the URL", () => {
    openUrl(WORKSPACE_JOBS_PATH);
    let store: Store | undefined;
    render(<WorkspaceStoreProbe onStore={(value) => (store = value)} />);

    act(() => store?.setAvailableOnly(true));
    expect(currentUrl()).toBe(`${WORKSPACE_JOBS_PATH}?available=1`);

    act(() => store?.setJobSource("tms"));
    expect(currentUrl()).toBe(`${WORKSPACE_JOBS_PATH}?available=1&source=tms`);

    act(() => store?.clearFilters());
    expect(currentUrl()).toBe(`${WORKSPACE_JOBS_PATH}?source=tms`);
  });

  it("keeps the last tab when switching twice before the router catches up", () => {
    openUrl(WORKSPACE_JOBS_PATH);
    let store: Store | undefined;
    const view = render(<WorkspaceStoreProbe onStore={(value) => (store = value)} />);

    act(() => store?.setJobSource("tms"));
    act(() => store?.setJobSource("native"));
    expect(currentUrl()).toBe(WORKSPACE_JOBS_PATH);

    // The router reports the TMS URL only now, after the address bar moved back to Native.
    router.reportedSearch = "source=tms";
    view.rerender(<WorkspaceStoreProbe onStore={(value) => (store = value)} />);
    expect(screen.getByTestId("source")).toHaveTextContent("native");
    expect(currentUrl()).toBe(WORKSPACE_JOBS_PATH);

    router.reportedSearch = null;
    view.rerender(<WorkspaceStoreProbe onStore={(value) => (store = value)} />);
    expect(store?.jobSource).toBe("native");
  });

  it("follows the URL when it changes by itself, as Back does", () => {
    openUrl(WORKSPACE_JOBS_PATH);
    const view = render(<WorkspaceStoreProbe onStore={() => {}} />);

    openUrl(`${WORKSPACE_JOBS_PATH}?source=tms`);
    view.rerender(<WorkspaceStoreProbe onStore={() => {}} />);
    expect(screen.getByTestId("source")).toHaveTextContent("tms");
  });
});
