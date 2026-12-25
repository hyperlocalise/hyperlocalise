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

import {
  HIDDEN_SAMPLE_PATH,
  projectFilesSample,
  TYPICAL_FILES,
  UNREADABLE_SAMPLE_PATH,
  WORST_FILES,
} from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/files/_components/project-files-samples.fixture";

import { ContentEditorFilesSidebar } from "./content-editor-files-sidebar";

const meta = {
  title: "Content Editor/Files Panel",
  component: ContentEditorFilesSidebar,
  parameters: { layout: "fullscreen" },
  args: {
    ...projectFilesSample(TYPICAL_FILES),
    onSelectFile: fn(),
    onSelectAllFiles: fn(),
    onHiddenFilesHiddenChange: fn(),
    fileActions: {
      organizationSlug: "acme",
      projectId: "project_1",
      highlightLocale: "fr",
      onDownloadFile: fn(),
      onSetFileHidden: fn(),
    },
  },
  argTypes: { className: { control: false } },
  decorators: [
    // The width the panel opens at.
    (Story) => (
      <div className="h-dvh w-70">
        <Story />
      </div>
    ),
  ],
} satisfies Meta<typeof ContentEditorFilesSidebar>;

export default meta;
type Story = StoryObj<typeof meta>;

function row(canvasElement: HTMLElement, sourcePath: string) {
  return canvasElement
    .querySelector("file-tree-container")
    ?.shadowRoot?.querySelector<HTMLElement>(`[data-source-path="${sourcePath}"]`);
}

export const Default: Story = {
  play: async ({ canvasElement, args }) => {
    await waitFor(() => {
      void expect(row(canvasElement, "marketing/pricing.json")).toHaveTextContent("10 left");
      void expect(row(canvasElement, "marketing/partners.docx")).toHaveTextContent("19 to review");
      void expect(row(canvasElement, "marketing/home.json")).toHaveTextContent("Approved");
    });
    // Its folder holds nothing else, so the row says where the file is.
    await expect(row(canvasElement, "app/mobile/en.xcstrings")).toHaveTextContent("app / mobile");
    await userEvent.click(row(canvasElement, "app/mobile/en.xcstrings")!);
    await expect(args.onSelectFile).toHaveBeenCalledWith("app/mobile/en.xcstrings");
  },
};

/** Names that differ only at the end, deep folders, other scripts, and very small and large files. */
export const WorstCase: Story = {
  args: projectFilesSample(WORST_FILES),
  play: async ({ canvasElement }) => {
    await waitFor(() => {
      void expect(row(canvasElement, UNREADABLE_SAMPLE_PATH)).toHaveTextContent("Couldn't read");
      void expect(row(canvasElement, HIDDEN_SAMPLE_PATH)).toHaveTextContent("Hidden");
    });
  },
};

/** As narrow as people can drag it. */
export const Narrowest: Story = {
  args: projectFilesSample(WORST_FILES),
  decorators: [
    (Story) => (
      <div className="h-full w-56">
        <Story />
      </div>
    ),
  ],
};

export const SearchByFolder: Story = {
  args: projectFilesSample(WORST_FILES),
  play: async ({ canvas, canvasElement }) => {
    await userEvent.type(canvas.getByRole("searchbox", { name: "Search files" }), "android");
    await waitFor(() => {
      void expect(
        row(canvasElement, "mobile/android/app/src/main/res/values/strings.xml"),
      ).toBeTruthy();
      void expect(row(canvasElement, "a.md")).toBeFalsy();
    });
  },
};

export const NoFiles: Story = {
  args: { files: [], fileProgress: [], selectedSourcePath: null },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No files yet")).toBeVisible();
  },
};
