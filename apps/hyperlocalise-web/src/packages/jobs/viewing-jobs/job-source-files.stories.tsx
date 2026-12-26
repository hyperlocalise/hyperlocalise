"use client";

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

import type { BrowsedFile } from "@/packages/files/browsing-files/browsed-file";

import { JobSourceFiles, type JobSourceFileDetails } from "./job-source-files";

function file(sourcePath: string): BrowsedFile {
  return {
    sourcePath,
    filename: sourcePath.split("/").at(-1)!,
    uploadedAt: "2026-12-20T09:00:00.000Z",
    byteSize: 4200,
    provider: null,
    latestJob: null,
  };
}

const meta = {
  title: "Packages/Jobs/Viewing jobs/Job Source Files",
  component: JobSourceFiles,
  tags: ["autodocs"],
  args: {
    files: [file("marketing/home.json"), file("marketing/pricing.json")],
    canOpenEditor: true,
    describeFile: (item): JobSourceFileDetails => ({
      name: item.sourcePath,
      targetLocale: "fr-FR",
      editorHref: `#${item.sourcePath}`,
    }),
    renderLink: (href) => <a href={href} />,
    onOpenEditor: fn(),
  },
} satisfies Meta<typeof JobSourceFiles>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "Open editor" })).toHaveAttribute(
      "href",
      "#marketing/home.json",
    );
  },
};

/** The job has no language for the file, so the editor can't open. */
export const NoLanguage: Story = {
  args: {
    describeFile: (item) => ({ name: item.sourcePath, targetLocale: null, editorHref: null }),
  },
};

/** The reader has no way into the editor. */
export const ListOnly: Story = { args: { canOpenEditor: false } };

export const Loading: Story = { args: { files: [], isLoading: true } };

export const NotLoaded: Story = {
  args: { files: [], loadError: "Couldn't load task files (503)." },
};

export const Empty: Story = { args: { files: [] } };
