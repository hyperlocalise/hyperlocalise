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
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ComponentProps } from "react";
import { IntlProvider } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { DEFAULT_GALLERY_QUERY } from "@/packages/screenshots/describing-screenshots/gallery";

import {
  galleryCoverageFixture,
  galleryFactsFixture,
  galleryItemsFixture,
} from "./gallery.fixture";
import { ScreenshotsPage } from "./screenshots-page";

const READ_ONLY_NOTICE = "Ask an admin or localization manager to upload or change screenshots.";

function view(overrides: Partial<ComponentProps<typeof ScreenshotsPage>> = {}) {
  return (
    <IntlProvider locale="en">
      <ScreenshotsPage
        canManage
        isProviderProject={false}
        isLoading={false}
        isError={false}
        onRetry={vi.fn()}
        items={galleryItemsFixture}
        {...galleryFactsFixture}
        coverage={galleryCoverageFixture}
        pageSize={48}
        query={DEFAULT_GALLERY_QUERY}
        onQueryChange={vi.fn()}
        files={[]}
        openId={null}
        onOpenItem={vi.fn()}
        renderPanel={() => null}
        onTagStrings={vi.fn()}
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
        onRename={vi.fn(async () => {})}
        isRenaming={false}
        onDelete={vi.fn(async () => undefined)}
        {...overrides}
      />
    </IntlProvider>
  );
}

const unknown = {
  canManage: false,
  items: [],
  total: 0,
  libraryTotal: 0,
  counts: null,
  attention: null,
  coverage: null,
};

const slot = (name: string) => document.querySelectorAll(`[data-slot="${name}"]`);
const uploadButton = () => screen.queryByRole("button", { name: "Upload" });

describe("ScreenshotsPage", () => {
  it("shows placeholders while loading, and nobody is called a viewer yet", () => {
    render(view({ ...unknown, isLoading: true }));

    expect(slot("picture-card-skeleton").length).toBeGreaterThan(0);
    expect(uploadButton()).toBeNull();
    expect(screen.queryByText(READ_ONLY_NOTICE)).toBeNull();
  });

  it("shows editors one Upload, and each kind with how many there are", async () => {
    const onQueryChange = vi.fn();
    render(view({ onQueryChange }));

    expect(slot("list-toolbar")[0]).toContainElement(uploadButton());
    expect(screen.queryByText(READ_ONLY_NOTICE)).toBeNull();
    expect(slot("picture-card")).toHaveLength(galleryItemsFixture.length);
    await userEvent.click(screen.getByRole("button", { name: "Videos 8" }));
    expect(onQueryChange).toHaveBeenCalledWith({ kind: "video" });
  });

  it("tells viewers who can upload, and lets them select only what they can download", () => {
    render(view({ canManage: false }));

    expect(uploadButton()).toBeNull();
    expect(screen.getByText(READ_ONLY_NOTICE)).toBeVisible();
    expect(screen.getAllByRole("checkbox")).toHaveLength(
      galleryItemsFixture.filter(({ type }) => type === "screenshot").length,
    );
  });

  it("does not call people viewers when the list fails before permissions are known", () => {
    render(view({ ...unknown, isError: true }));

    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.queryByText(READ_ONLY_NOTICE)).toBeNull();
    expect(uploadButton()).toBeNull();
  });

  it("matches and downloads only the images of a mixed selection, and deletes all of it", async () => {
    const onDownload = vi.fn();
    const onDelete = vi.fn(async () => undefined);
    render(view({ onDownload, onDelete, selectedIds: new Set(["shot-checkout", "product-tour"]) }));
    const bar = within(screen.getByRole("toolbar", { name: "Actions for selected rows" }));

    expect(bar.getByRole("button", { name: "Match 1 image" })).toBeVisible();
    await userEvent.click(bar.getByRole("button", { name: "Download 1 image" }));
    expect(onDownload).toHaveBeenCalledWith(["shot-checkout"]);
    await userEvent.click(bar.getByRole("button", { name: "Delete" }));
    await userEvent.click(await screen.findByRole("button", { name: "Delete 2 screenshots" }));
    expect(onDelete).toHaveBeenCalledWith(galleryItemsFixture.slice(0, 2));
  });

  it("steps through the gallery with J, and closes the details with Escape", async () => {
    const onOpenItem = vi.fn();
    render(view({ openId: "shot-checkout", onOpenItem }));

    await userEvent.keyboard("j");
    expect(onOpenItem).toHaveBeenLastCalledWith("product-tour");
    await userEvent.keyboard("{Escape}");
    expect(onOpenItem).toHaveBeenLastCalledWith(null);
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
