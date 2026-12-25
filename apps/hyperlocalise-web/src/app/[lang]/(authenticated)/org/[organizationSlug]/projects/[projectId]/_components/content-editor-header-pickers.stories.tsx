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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { createProjectFileRecord } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files.fixture";

import { ContentEditorFileTreePicker } from "./content-editor-header-pickers";

const files = [
  "marketing/home.json",
  "marketing/pricing.json",
  "marketing/campaigns/2026-end-of-year-reactivation-email-for-inactive-enterprise-customers-v12-final.json",
  "app/mobile/en.xcstrings",
  "docs/getting-started.md",
].map((sourcePath) =>
  createProjectFileRecord({
    sourcePath,
    filename: sourcePath.slice(sourcePath.lastIndexOf("/") + 1),
  }),
);

const meta = {
  title: "CAT/Header Pickers/Choose Source File",
  component: ContentEditorFileTreePicker,
  parameters: { layout: "padded" },
  args: {
    files,
    selectedSourcePath: "marketing/home.json",
    onSelectFile: fn(),
    onSelectAllFiles: fn(),
    repositoryFullNames: [
      "__all__",
      "github:northwind-industries-holdings/customer-facing-billing-and-payments-web",
      "gitlab:acme/docs",
    ],
    selectedRepositoryFullName: "gitlab:acme/docs",
    onRepositoryChange: fn(),
  },
} satisfies Meta<typeof ContentEditorFileTreePicker>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Shown where the window is too narrow for the list of files beside the strings. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Source file/ }));
    const dialog = await screen.findByRole("dialog", { name: "Choose source file" });
    await waitFor(() => expect(dialog).toBeVisible());
    await waitFor(() => expect(dialog.querySelector("file-tree-container")).toBeTruthy());
  },
};

export const AllFiles: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Source file/ }));
    const dialog = within(await screen.findByRole("dialog"));
    // Searching must not open the file that was chosen before.
    await userEvent.type(dialog.getByRole("searchbox"), "pricing{Enter}");
    await expect(args.onSelectFile).not.toHaveBeenCalled();
    await userEvent.click(dialog.getByRole("button", { name: "All Files" }));
    await userEvent.click(dialog.getByRole("button", { name: /^Code repository/ }));
    await userEvent.click(await screen.findByRole("option", { name: /billing-and-payments/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Open file" }));
    await expect(args.onRepositoryChange).toHaveBeenCalledWith(
      "github:northwind-industries-holdings/customer-facing-billing-and-payments-web",
      expect.any(String),
    );
    await expect(args.onSelectAllFiles).toHaveBeenCalled();
  },
};
