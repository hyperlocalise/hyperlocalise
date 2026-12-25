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
import { expect, waitFor } from "storybook/test";

import { LocaleMenu } from "@/components/locale-menu/locale-menu";
import { DoneMark } from "@/components/ui/done-mark";
import { BranchFilter } from "@/packages/projects/managing-branches/branch-filter";

import { ProjectFilesHeader } from "./project-files-header";

const meta = {
  title: "Packages/Files/Browsing files/Files Header",
  component: ProjectFilesHeader,
  parameters: { layout: "padded" },
  args: {
    count: 128,
    actions: (
      <>
        <LocaleMenu
          name="Language of the work left"
          value="fr-FR"
          locales={["fr-FR", "de-DE"]}
          onValueChange={() => undefined}
          showCaret
        />
        <BranchFilter
          allowAllBranches={false}
          branches={[
            { name: "main", title: null },
            { name: "feature-checkout", title: "Feature checkout" },
          ]}
          selectedBranch="main"
          onSelectedBranchChange={() => undefined}
        />
      </>
    ),
  },
} satisfies Meta<typeof ProjectFilesHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Project files" })).toBeVisible();
    await expect(canvas.getByText("128 files")).toBeVisible();
  },
};

export const FilesUploaded: Story = {
  args: { mark: <DoneMark>8 files uploaded</DoneMark> },
  play: async ({ canvas }) => {
    await waitFor(() => expect(canvas.getByText("8 files uploaded")).toBeVisible());
  },
};

export const MoreThanLoaded: Story = {
  args: { count: 500, hasMore: true },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("500+ files")).toBeVisible();
  },
};

export const Loading: Story = { args: { status: "loading", count: 0 } };

export const Failed: Story = {
  args: { status: "failed", count: 0 },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load files")).toBeVisible();
  },
};
