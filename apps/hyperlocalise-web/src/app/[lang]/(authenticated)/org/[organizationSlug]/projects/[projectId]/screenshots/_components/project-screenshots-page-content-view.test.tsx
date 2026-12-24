// @vitest-environment happy-dom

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
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { projectScreenshotsFixture } from "./project-screenshots.fixture";
import {
  DEFAULT_PROJECT_SCREENSHOTS_QUERY,
  ProjectScreenshotsPageContentView,
} from "./project-screenshots-page-content-view";

const READ_ONLY_NOTICE =
  "You can view screenshots. Ask a project manager to upload or change them.";

function view(overrides: Partial<ComponentProps<typeof ProjectScreenshotsPageContentView>> = {}) {
  return (
    <IntlProvider locale="en">
      <ProjectScreenshotsPageContentView
        canManage
        isProviderProject={false}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        screenshots={projectScreenshotsFixture}
        total={projectScreenshotsFixture.length}
        offset={0}
        pageSize={48}
        onOffsetChange={vi.fn()}
        query={DEFAULT_PROJECT_SCREENSHOTS_QUERY}
        onQueryChange={vi.fn()}
        files={[]}
        matchStatusById={{}}
        selectedIds={new Set()}
        onSelectedIdsChange={vi.fn()}
        uploads={[]}
        onUploadFiles={vi.fn()}
        onClearUploads={vi.fn()}
        matchAfterUpload={false}
        onMatchAfterUploadChange={vi.fn()}
        matchAfterUploadScope={{ kind: "project" }}
        onMatchAfterUploadScopeChange={vi.fn()}
        onSearchKeys={vi.fn(async () => [])}
        onMatch={vi.fn(async () => undefined)}
        bulkRun={null}
        onDownload={vi.fn()}
        downloadingCount={0}
        onRename={vi.fn(async () => true)}
        isRenaming={false}
        onDelete={vi.fn(async () => undefined)}
        {...overrides}
      />
    </IntlProvider>
  );
}

const unknownPermissions = { canManage: false, screenshots: [], total: 0 };
const loading = { ...unknownPermissions, isLoading: true };

const slot = (name: string) => document.querySelectorAll(`[data-slot="${name}"]`);
const uploadButton = () => screen.queryByRole("button", { name: "Upload screenshots" });
const viewOnlyButton = () => screen.queryByRole("button", { name: "View only" });

describe("ProjectScreenshotsPageContentView", () => {
  it("reserves the header action, selection row and cards while loading", () => {
    render(view(loading));

    expect(slot("screenshots-header-action")).toHaveLength(1);
    expect(screen.queryAllByTestId("screenshots-selection-skeleton")).toHaveLength(1);
    expect(slot("screenshot-card-skeleton")).toHaveLength(6);
    expect(uploadButton()).toBeNull();
    expect(viewOnlyButton()).toBeNull();
    expect(screen.queryByText(READ_ONLY_NOTICE)).toBeNull();
  });

  it("shows editors Upload in the reserved space, without a read-only notice", () => {
    const { rerender } = render(view(loading));
    rerender(view());

    expect(slot("screenshots-header-action")[0]).toContainElement(uploadButton());
    expect(viewOnlyButton()).toBeNull();
    expect(screen.queryAllByTestId("screenshots-selection-skeleton")).toHaveLength(0);
    expect(slot("screenshot-card-skeleton")).toHaveLength(0);
    expect(screen.getByText("4 screenshots")).toBeVisible();
  });

  it("opens the read-only explanation from the reserved space for viewers", async () => {
    const user = userEvent.setup();
    const { rerender } = render(view(loading));
    rerender(view({ canManage: false }));

    expect(uploadButton()).toBeNull();
    expect(slot("screenshots-header-action")[0]).toContainElement(viewOnlyButton());
    expect(screen.queryByText(READ_ONLY_NOTICE)).toBeNull();
    await user.click(viewOnlyButton()!);
    expect(await screen.findByText(READ_ONLY_NOTICE)).toBeVisible();
  });

  it("does not call people viewers when the list fails before permissions are known", () => {
    render(view({ ...unknownPermissions, isError: true }));

    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(viewOnlyButton()).toBeNull();
    expect(uploadButton()).toBeNull();
  });

  it("shows a retry's progress with nothing selected, and locks the selection", async () => {
    const onStop = vi.fn();
    const progress = { completed: 1, failed: 0, total: 4 };
    render(view({ bulkRun: { action: "delete", progress, isStopping: false, onStop } }));

    expect(screen.getByText("Deleting screenshots")).toBeVisible();
    for (const checkbox of screen.getAllByRole("checkbox")) {
      expect(checkbox).toHaveAttribute("aria-disabled", "true");
    }
    await userEvent.click(await screen.findByRole("button", { name: "Stop" }));
    expect(onStop).toHaveBeenCalledTimes(1);
  });
});
