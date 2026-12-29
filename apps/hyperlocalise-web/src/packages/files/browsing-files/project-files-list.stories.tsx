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
import { expect, fn, userEvent } from "storybook/test";

import { FailureNotice } from "@/components/ui/failure-notice";

import { ProjectFilesList } from "./project-files-list";
import { projectFilesSample, TYPICAL_FILES } from "./project-files-samples.fixture";

const meta = {
  title: "Packages/Files/Browsing files/Files List",
  component: ProjectFilesList,
  parameters: { layout: "padded" },
  args: {
    ...projectFilesSample(TYPICAL_FILES),
    isProviderProject: false,
    canUpload: true,
    onOpenFile: fn(),
  },
} satisfies Meta<typeof ProjectFilesList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FileSelected: Story = {
  args: { selectedSourcePath: "marketing/pricing.json" },
};

/** They pressed a file that can't open. Its row stays marked. */
export const FileDidNotOpen: Story = {
  args: {
    selectedSourcePath: "marketing/pricing.json",
    openFailure: <FailureNotice title="Couldn't open pricing.json" />,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't open pricing.json")).toBeVisible();
  },
};

export const MoreFiles: Story = {
  args: { more: { loading: false, onLoad: fn() } },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Show( \d+)? more$/ }));
    await expect(args.more?.onLoad).toHaveBeenCalled();
  },
};

/** The files are here without their progress. */
export const ProgressFailed: Story = {
  args: { progressFailure: { retrying: false, onRetry: fn() } },
  play: async ({ args, canvas }) => {
    await expect(
      canvas.getByText("Couldn't load how much of each file is translated"),
    ).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Try again" }));
    await expect(args.progressFailure?.onRetry).toHaveBeenCalled();
  },
};

export const NoFiles: Story = {
  args: { files: [], fileProgress: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No files yet")).toBeVisible();
  },
};
