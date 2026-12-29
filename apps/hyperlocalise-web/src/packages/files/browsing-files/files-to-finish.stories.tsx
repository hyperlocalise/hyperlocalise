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
import { expect, fn } from "storybook/test";

import { Box } from "@/components/ui/layout/box";
import { StatusBadge } from "@/components/ui/status-badge";

import { FilesToFinish } from "./files-to-finish";
import { projectFilesSample, TYPICAL_FILES, WORST_FILES } from "./project-files-samples.fixture";

const meta = {
  title: "Packages/Files/Browsing files/Files To Finish",
  component: FilesToFinish,
  parameters: { layout: "padded" },
  args: {
    files: projectFilesSample(TYPICAL_FILES).fileProgress,
    summary: <StatusBadge status="running">1,120 words left</StatusBadge>,
    renderLink: ({ sourcePath }, work) => <a href={`#${work}/${sourcePath}`} />,
    renderFilesPageLink: (label) => <a href="#files">{label}</a>,
  },
} satisfies Meta<typeof FilesToFinish>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The most work comes first, and a file opens on the strings that need it. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "3 files with work left" })).toBeVisible();
    const links = canvas.getAllByRole("link");
    await expect(links.map((link) => link.getAttribute("href"))).toEqual([
      "#untranslated/app/mobile/en.xcstrings",
      "#untranslated/marketing/pricing.json",
      "#needs_review/marketing/partners.docx",
    ]);
    await expect(canvas.getByText("19 to review")).toBeVisible();
    await expect(canvas.queryByText("home.json")).toBeNull();
  },
};

/** The Files page has the rest, with a search. */
export const ManyFiles: Story = {
  args: { files: projectFilesSample(WORST_FILES).fileProgress },
  play: async ({ canvas }) => {
    await expect(canvas.getAllByRole("listitem")).toHaveLength(8);
    await expect(canvas.getByRole("link", { name: /more in Files/ })).toBeVisible();
  },
};

/** On a phone and in a side panel, what is left is below the name. */
export const Stacked: Story = {
  args: { files: projectFilesSample(WORST_FILES).fileProgress, layout: "stacked" },
  render: (args) => (
    <Box maxWidth="step">
      <FilesToFinish {...args} />
    </Box>
  ),
};

/** The files of some connected TMSs don't open in the editor. */
export const WithoutLinks: Story = {
  args: { renderLink: undefined },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("link")).toBeNull();
  },
};

export const Finished: Story = {
  args: { files: projectFilesSample([["marketing/home.json", 48, 48, 48]]).fileProgress },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Every file is translated and approved.")).toBeVisible();
  },
};

export const NoFiles: Story = { args: { files: [] } };

export const Loading: Story = { args: { files: [], isLoading: true } };

export const Failed: Story = {
  args: { files: [], isError: true, onRetry: fn() },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't load the files")).toBeVisible();
    await expect(canvas.queryByText("Every file is translated and approved.")).toBeNull();
  },
};
