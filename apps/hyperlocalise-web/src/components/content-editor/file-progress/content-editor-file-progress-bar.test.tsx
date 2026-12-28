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

import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useCallback, type ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import {
  AppShellStoreProvider,
  useAppShellStore,
} from "@/components/app-shell/store/app-shell-store-context";

import { ContentEditorFileProgressBar } from "./content-editor-file-progress-bar";

const mocks = vi.hoisted(() => ({
  fetchQueuePage: vi.fn(),
  fetchFileProgress: vi.fn(),
  setFilter: vi.fn(),
  showCompactPanel: vi.fn(),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/org/acme/projects/p1/strings" }));
vi.mock("@/lib/go-svc/use-go-svc-client", () => ({ useGoSvcClient: () => ({ client: {} }) }));
vi.mock("../project-file/project-file-content-editor-api", () => ({
  fetchProjectFileContentEditorQueuePage: mocks.fetchQueuePage,
}));
vi.mock("@/lib/projects/project-file-progress", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  fetchProjectFileProgress: mocks.fetchFileProgress,
}));
vi.mock("../workspace/content-editor-workspace-context", () => ({
  useContentEditorWorkspace: () => ({
    queue: { setFilter: mocks.setFilter },
    viewInputs: { showCompactPanel: mocks.showCompactPanel },
  }),
}));

type Props = ComponentProps<typeof ContentEditorFileProgressBar>;

function Footer() {
  const store = useAppShellStore();
  return (
    <footer ref={useCallback((el: HTMLElement | null) => store.setFooterFileSlot(el), [store])} />
  );
}

function renderBar({
  hasFooter = true,
  scope,
  ...props
}: { hasFooter?: boolean; scope?: Partial<Props["scope"]> } & Partial<Omit<Props, "scope">> = {}) {
  const onQueueFilterChange = vi.fn();
  render(
    <QueryClientProvider client={new QueryClient()}>
      <IntlProvider locale="en">
        <AppShellStoreProvider defaultNavigationGroups={[]}>
          <ContentEditorFileProgressBar
            scope={{
              organizationSlug: "acme",
              projectId: "p1",
              sourcePath: "home.json",
              targetLocale: "vi",
              sourcePaths: null,
              branch: null,
              taskScoped: false,
              isNativeProject: true,
              ...scope,
            }}
            queueFilter="all"
            hasQualifier={false}
            availableQueueFilters={[
              "all",
              "untranslated",
              "needs_review",
              "reviewed",
              "qa_issues",
              "has_issues",
            ]}
            onQueueFilterChange={onQueueFilterChange}
            {...props}
          />
          {hasFooter ? <Footer /> : null}
        </AppShellStoreProvider>
      </IntlProvider>
    </QueryClientProvider>,
  );
  return onQueueFilterChange;
}

const QUEUE_COUNTS: Record<string, number> = {
  untranslated: 4,
  needs_review: 3,
  reviewed: 1,
  qa_issues: 7,
  has_issues: 2,
};

describe("ContentEditorFileProgressBar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchQueuePage.mockImplementation(async ({ queueFilter }: { queueFilter: string }) => ({
      pagination: { totalCount: QUEUE_COUNTS[queueFilter] },
    }));
    mocks.fetchFileProgress.mockResolvedValue([
      {
        sourcePath: "home.json",
        phrases: { total: 50, translated: 40, approved: 32 },
        words: { total: 400, translated: 300, approved: 252 },
      },
    ]);
  });

  it("shows the counts of the open file in the footer, and filters the list by them", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = renderBar();

    const untranslated = await screen.findByRole("button", { name: "10 Untranslated" });
    expect(untranslated.closest("footer")).toBeTruthy();
    expect(await screen.findByRole("button", { name: "7 QA issues" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "2 Open queries" })).toBeTruthy();

    await user.click(untranslated);
    expect(mocks.setFilter).toHaveBeenCalledWith("untranslated");
    expect(onQueueFilterChange).toHaveBeenCalledWith("untranslated");
  });

  it("shows every string again when the active count is pressed", async () => {
    const user = userEvent.setup();
    const onQueueFilterChange = renderBar({ queueFilter: "untranslated" });
    await user.click(await screen.findByRole("button", { name: "10 Untranslated", pressed: true }));
    expect(onQueueFilterChange).toHaveBeenCalledWith("all");
  });

  it("counts only the strings of a task", async () => {
    renderBar({ scope: { jobId: "job_1" } });

    expect(await screen.findByRole("button", { name: "4 Untranslated" })).toBeTruthy();
    expect(mocks.fetchFileProgress).not.toHaveBeenCalled();
    for (const [input] of mocks.fetchQueuePage.mock.calls) {
      expect(input.queueAdvanced).toContain("job_1");
    }
  });

  it("does not ask for the project's queries for someone here through a task", async () => {
    renderBar({ scope: { taskScoped: true } });

    await screen.findByRole("button", { name: "4 Untranslated" });
    expect(screen.queryByRole("button", { name: /Open queries/ })).toBeNull();
    expect(mocks.fetchFileProgress).not.toHaveBeenCalled();
  });

  it("loads nothing where the app has no footer", async () => {
    renderBar({ hasFooter: false });
    await act(async () => {});
    expect(mocks.fetchFileProgress).not.toHaveBeenCalled();
    expect(mocks.fetchQueuePage).not.toHaveBeenCalled();
  });
});
