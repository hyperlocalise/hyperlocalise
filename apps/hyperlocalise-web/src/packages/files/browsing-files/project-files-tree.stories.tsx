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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { ProjectFilesTree } from "./project-files-tree";
import { createBrowsedFile } from "./browsed-file.fixture";

const files = [
  createBrowsedFile({ latestJob: { status: "running" } }),
  createBrowsedFile({
    sourcePath: "marketing/pricing.json",
    latestJob: { status: "waiting_for_review" },
  }),
  createBrowsedFile({ sourcePath: "app/mobile/en.xcstrings" }),
];

const meta = {
  title: "Packages/Files/Browsing files/Files Tree",
  component: ProjectFilesTree,
  parameters: {
    layout: "padded",
  },
  args: {
    files,
    selectedSourcePath: "marketing/home.json",
    onSelectFile: fn(),
  },
} satisfies Meta<typeof ProjectFilesTree>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
    });
  },
};

export const SelectFile: Story = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => {
      void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
    });

    const treeContainer = canvasElement.querySelector("file-tree-container");
    const pricingRow = treeContainer?.shadowRoot?.querySelector(
      '[data-source-path="marketing/pricing.json"]',
    );
    if (!pricingRow) {
      throw new Error("Expected pricing.json row in file tree");
    }

    await userEvent.click(pricingRow);
    await expect(args.onSelectFile).toHaveBeenCalledWith("marketing/pricing.json");
  },
};

export const SearchFiles: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search files" }), "pricing");

    await waitFor(() => {
      const root = canvasElement.querySelector("file-tree-container")?.shadowRoot;
      void expect(root?.querySelector('[data-source-path="marketing/pricing.json"]')).toBeTruthy();
      void expect(root?.querySelector('[data-source-path="marketing/home.json"]')).toBeFalsy();
    });
  },
};

export const SearchWithNoMatch: Story = {
  play: async ({ canvas, canvasElement }) => {
    const search = canvas.getByRole("searchbox", { name: "Search files" });
    await userEvent.type(search, "nothing-like-this");

    await expect(await canvas.findByText("No files match this search.")).toBeVisible();
    await expect(canvasElement.querySelector("file-tree-container")).not.toBeVisible();
    await expect(search).toBeVisible();
  },
};

/** A file's row says what was just done to it, for two seconds. */
export const FileJustSaved: Story = {
  args: {
    doneLabelAt: (sourcePath) => (sourcePath === "marketing/pricing.json" ? "Saved" : null),
  },
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      const row = canvasElement
        .querySelector("file-tree-container")
        ?.shadowRoot?.querySelector('[data-source-path="marketing/pricing.json"]');
      void expect(row).toHaveTextContent("Saved");
      void expect(row?.querySelector('use[href$="project-files-mark-done"]')).toBeTruthy();
    });
  },
};
