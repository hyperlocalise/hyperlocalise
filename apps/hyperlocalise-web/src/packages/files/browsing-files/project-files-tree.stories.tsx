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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ProjectFilesTree } from "./project-files-tree";
import { ALL_FILE_CAPABILITIES, createBrowsedFile } from "./browsed-file.fixture";
import { SEARCH_HIGHLIGHT } from "./arranging-rows/project-files-tree-styles";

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

const fileActions = {
  capabilitiesOf: () => ALL_FILE_CAPABILITIES,
  onViewStrings: fn(),
  onTranslateFile: fn(),
  onImportFile: fn(),
  onDownloadFile: fn(),
  onSegmentationSettings: fn(),
  onMessageFormatSettings: fn(),
  onImportSettings: fn(),
  onSetFileHidden: fn(),
  onMoveFile: fn(),
  onDeleteFile: fn(),
};

/** The tree draws its rows in a shadow root, where `canvas` doesn't look. */
function findInTree(canvasElement: HTMLElement, selector: string) {
  return waitFor(() => {
    const element = canvasElement
      .querySelector("file-tree-container")
      ?.shadowRoot?.querySelector<HTMLElement>(selector);
    if (!element) throw new Error(`Expected ${selector} in the file tree`);
    return element;
  });
}

/** A right-click on a file opens its menu and leaves the open file as it is. */
export const RightClickOnFile: Story = {
  args: { fileActions },
  play: async ({ args, canvasElement }) => {
    const pricing = await findInTree(canvasElement, '[data-source-path="marketing/pricing.json"]');
    await userEvent.pointer({ keys: "[MouseRight]", target: pricing });
    await screen.findByRole("menu", { name: "Actions for pricing.json" });
    await expect(args.onSelectFile).not.toHaveBeenCalled();

    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());

    const home = await findInTree(canvasElement, '[data-source-path="marketing/home.json"]');
    await userEvent.pointer({ keys: "[MouseRight]", target: home });
    await screen.findByRole("menu", { name: "Actions for home.json" });
    await userEvent.click(screen.getByRole("menuitem", { name: "Download" }));
    await waitFor(() =>
      expect(fileActions.onDownloadFile).toHaveBeenCalledWith(
        expect.objectContaining({ sourcePath: "marketing/home.json" }),
      ),
    );
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  },
};

/** The arrow keys stay in the menu, although the tree focuses its row while the menu opens. */
export const MenuWithKeyboard: Story = {
  args: { fileActions },
  play: async ({ canvasElement }) => {
    const pricing = await findInTree(canvasElement, '[data-source-path="marketing/pricing.json"]');
    await userEvent.hover(pricing);
    await userEvent.click(await findInTree(canvasElement, '[aria-label="Options"]'));
    const menu = await screen.findByRole("menu", { name: "Actions for pricing.json" });
    await new Promise((resolve) => window.setTimeout(resolve, 200));
    await expect(menu.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{End}{Enter}");
    await waitFor(() => expect(fileActions.onDeleteFile).toHaveBeenCalled());
  },
};

/** A folder has no menu of its own, so the browser's menu opens there. */
export const RightClickOnFolder: Story = {
  args: { fileActions },
  play: async ({ canvasElement }) => {
    const folder = await findInTree(canvasElement, '[data-item-type="folder"]');
    const event = new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      composed: true,
      button: 2,
    });
    folder.dispatchEvent(event);
    await expect(event.defaultPrevented).toBe(false);
    await expect(screen.queryByRole("menu")).toBeNull();
  },
};

export const SearchFiles: Story = {
  play: async ({ canvas, canvasElement }) => {
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search files" }), "pricing");

    await waitFor(() => {
      const root = canvasElement.querySelector("file-tree-container")?.shadowRoot;
      void expect(root?.querySelector('[data-source-path="marketing/pricing.json"]')).toBeTruthy();
      void expect(root?.querySelector('[data-source-path="marketing/home.json"]')).toBeFalsy();
      const marks = Array.from(CSS.highlights.get(SEARCH_HIGHLIGHT) ?? [], String);
      void expect(marks).toEqual(["pricing"]);
    });
  },
};

export const SearchWithNoMatch: Story = {
  play: async ({ canvas, canvasElement }) => {
    const search = canvas.getByRole("searchbox", { name: "Search files" });
    await userEvent.type(search, "nothing-like-this");

    await expect(await canvas.findByText("No files match “nothing-like-this”")).toBeVisible();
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
