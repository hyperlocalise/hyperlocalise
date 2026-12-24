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
import { expect, fn, userEvent, waitFor, fireEvent } from "storybook/test";

import { ProjectFilesTree } from "./project-files-tree";
import { projectFilesFixture } from "./project-files.fixture";

const meta = {
  title: "App/Project/Files/Tree",
  component: ProjectFilesTree,
  parameters: {
    layout: "padded",
  },
  args: {
    files: projectFilesFixture,
    selectedSourcePath: projectFilesFixture[0]?.sourcePath ?? null,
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
      '[data-item-path="marketing/pricing.json"]',
    );
    if (!pricingRow) {
      throw new Error("Expected pricing.json row in file tree");
    }

    await userEvent.click(pricingRow);
    await expect(args.onSelectFile).toHaveBeenCalledWith("marketing/pricing.json");
  },
};

export const SearchFiles: Story = {
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
    });

    const treeContainer = canvasElement.querySelector("file-tree-container");
    const searchInput = treeContainer?.shadowRoot?.querySelector("[data-file-tree-search-input]");
    if (!(searchInput instanceof HTMLInputElement)) {
      throw new Error("Expected built-in file tree search input");
    }
    await expect(searchInput.getAttribute("aria-label")).toBe("Search files");

    // Simulated keys lose their place in this field, which the tree draws in its own shadow root.
    await fireEvent.input(searchInput, { target: { value: "pricing" } });

    await waitFor(() => {
      const pricingRow = treeContainer?.shadowRoot?.querySelector(
        '[data-item-path="marketing/pricing.json"]',
      );
      const homeRow = treeContainer?.shadowRoot?.querySelector(
        '[data-item-path="marketing/home.json"]',
      );
      void expect(pricingRow).toBeTruthy();
      void expect(homeRow).toBeFalsy();
    });
  },
};

export const SearchWithNoMatch: Story = {
  play: async ({ canvas, canvasElement }) => {
    await waitFor(() => {
      void expect(canvasElement.querySelector("file-tree-container")).toBeTruthy();
    });

    const root = canvasElement.querySelector("file-tree-container")?.shadowRoot;
    const searchInput = root?.querySelector("[data-file-tree-search-input]");
    if (!(searchInput instanceof HTMLInputElement)) {
      throw new Error("Expected built-in file tree search input");
    }
    await userEvent.type(searchInput, "nothing-like-this");

    await waitFor(async () =>
      expect(await canvas.findByText("No files match this search.")).toBeVisible(),
    );
    // The tree library keeps the folders in the DOM when nothing matches.
    await expect(root?.querySelector('[data-item-path="marketing/"]')).not.toBeVisible();
    await waitFor(() => expect(searchInput).toBeVisible());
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
        ?.shadowRoot?.querySelector('[data-item-path="marketing/pricing.json"]');
      void expect(row).toHaveTextContent("Saved");
      void expect(row?.querySelector('use[href$="file-tree-custom-done"]')).toBeTruthy();
    });
  },
};
