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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";
import { useState } from "react";
import { expect, fn, userEvent } from "storybook/test";

import { DEFAULT_GALLERY_QUERY } from "@/packages/screenshots/describing-screenshots/gallery";
import {
  galleryCoverageFixture,
  galleryFactsFixture,
  galleryFilesFixture,
  galleryItemsFixture,
} from "@/packages/screenshots/managing-screenshots/gallery.fixture";
import { ScreenshotsPage } from "@/packages/screenshots/managing-screenshots/screenshots-page";

import { useProjectScreenshotsSavedViews } from "./use-project-screenshots-saved-views";

const meta = {
  title: "App/Project/Screenshots/Saved views",
  component: ScreenshotsPage,
  parameters: { layout: "fullscreen" },
  args: {
    canManage: true,
    isProviderProject: false,
    isLoading: false,
    isError: false,
    onRetry: fn(),
    items: galleryItemsFixture,
    ...galleryFactsFixture,
    coverage: galleryCoverageFixture,
    openId: null,
    onOpenItem: fn(),
    renderPanel: () => null,
    onTagStrings: fn(),
    pageSize: 48,
    query: DEFAULT_GALLERY_QUERY,
    onQueryChange: fn(),
    files: galleryFilesFixture,
    matchStatusById: {},
    selectedIds: new Set<string>(),
    onSelectedIdsChange: fn(),
    uploads: [],
    onUploadFiles: fn(),
    onClearUploads: fn(),
    matchAfterUpload: false,
    onMatchAfterUploadChange: fn(),
    matchAfterUploadScope: { kind: "project" },
    onMatchAfterUploadScopeChange: fn(),
    onSearchKeys: fn(async () => [
      { id: "key-1", key: "checkout.title", sourceText: "Checkout" },
      { id: "key-2", key: "checkout.pay", sourceText: "Pay now" },
    ]),
    onMatch: fn(async () => undefined),
    bulkRun: null,
    onDownload: fn(),
    downloadingCount: 0,
    onRename: fn(async () => {}),
    isRenaming: false,
    onDelete: fn(async () => undefined),
  },
} satisfies Meta<typeof ScreenshotsPage>;

export default meta;
type Story = StoryObj<typeof meta>;

const savedView = {
  list: "screenshots",
  projectId: null,
  description: "",
  createdAt: "2026-12-24T00:00:00Z",
  updatedAt: "2026-12-24T00:00:00Z",
};

/** The person's views start the line above the list. A view of a file shows only in the file's project. */
export const SavedViews: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/saved-views", () =>
          HttpResponse.json({
            savedViews: [
              {
                ...savedView,
                id: "view_unbound",
                name: "Figma without strings",
                icon: { type: "icon", name: "warning", color: "butter" },
                state: { filter: "unbound", source: "figma" },
              },
              {
                ...savedView,
                id: "view_file",
                name: "Checkout file",
                icon: null,
                state: { sourcePath: "locales/en/checkout.json", projectId: "project_other" },
              },
            ],
          }),
        ),
      ],
    },
  },
  render: function SavedViewsStory(args) {
    const [query, setQuery] = useState(args.query);
    const savedViews = useProjectScreenshotsSavedViews({
      organizationSlug: "acme",
      projectId: "project_web",
      state: query,
      onOpen: setQuery,
    });
    return (
      <ScreenshotsPage
        {...args}
        query={query}
        onQueryChange={(change) => setQuery((current) => ({ ...current, ...change }))}
        savedViews={savedViews}
      />
    );
  },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Figma without strings" }));
    await expect(
      await canvas.findByRole("button", { name: "Figma without strings", pressed: true }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Source: Figma. Change" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Checkout file" })).toBeNull();
  },
};
