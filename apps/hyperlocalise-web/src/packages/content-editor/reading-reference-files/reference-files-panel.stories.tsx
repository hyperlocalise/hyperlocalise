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
import { useState, type ComponentProps } from "react";
import { expect, fn } from "storybook/test";

import { Box } from "@/components/ui/layout/box";

import { readReferenceFile } from "./reference-file-content";
import { ReferenceFilesPanel, type OpenReferenceFile } from "./reference-files-panel";
import { storyReferenceFileBlob, storyReferenceFiles } from "./reference-files.fixture";

const files = storyReferenceFiles;

/** Opens files as the editor does, from samples. */
function Panel({ open: initial, ...props }: ComponentProps<typeof ReferenceFilesPanel>) {
  const [open, setOpen] = useState<OpenReferenceFile | null>(initial);
  return (
    <Box display="flex" flexDirection="column" height="full" border="standard">
      <ReferenceFilesPanel
        {...props}
        open={open}
        onOpen={(file) => {
          props.onOpen(file);
          const blob = storyReferenceFileBlob(file.filename);
          setOpen({ fileId: file.id, status: blob ? "opening" : "ready", content: null });
          if (!blob) return;
          void readReferenceFile(file.filename, blob).then((content) =>
            setOpen({ fileId: file.id, status: "ready", content }),
          );
        }}
        onClose={() => {
          props.onClose();
          setOpen(null);
        }}
      />
    </Box>
  );
}

const meta = {
  title: "Packages/Content Editor/Reading reference files/Reference Files Panel",
  component: ReferenceFilesPanel,
  tags: ["autodocs"],
  decorators: [
    (Story) => (
      <div className="h-140 w-108 max-w-full">
        <Story />
      </div>
    ),
  ],
  args: { files, open: null, onOpen: fn(), onClose: fn(), onDownload: fn(async () => {}) },
  render: (args) => <Panel {...args} />,
} satisfies Meta<typeof ReferenceFilesPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Opens a file, goes back to the list, and downloads one. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^tone-of-voice\.md/ }));
    await expect(await canvas.findByText("Friendly, never cute")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "All reference files" }));
    await userEvent.click(canvas.getByRole("button", { name: "Download brand-fonts.zip" }));
    await expect(args.onDownload).toHaveBeenCalledWith(files[4]);
  },
};

/** The browser's own PDF viewer where it has one, and pages without zoom elsewhere. */
export const Pdf: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^checkout-brief\.pdf/ }));
    await expect(await canvas.findByRole("button", { name: "All reference files" })).toBeVisible();
  },
};

/** A click shows the image full size. */
export const Image: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^checkout-layout\.svg/ }));
    await expect(await canvas.findByRole("img", { name: "checkout-layout.svg" })).toBeVisible();
  },
};

export const Text: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^product-names\.csv/ }));
    await expect(await canvas.findByText(/Quick Pay/)).toBeVisible();
  },
};

/** The start of a very long file. */
export const LongText: Story = {
  args: {
    files: [files[3]],
    open: {
      fileId: "file_4",
      status: "ready",
      content: {
        viewer: { type: "text" },
        text: "Quick Pay,do not translate\n".repeat(60),
        isCut: true,
      },
    },
  },
};

/** A job's only file has no list to go back to. */
export const Opening: Story = {
  args: { files: [files[0]], open: { fileId: "file_1", status: "opening", content: null } },
};

export const Failed: Story = {
  args: { open: { fileId: "file_1", status: "failed", content: null } },
};

/** A kind of file with no viewer. */
export const DownloadOnly: Story = {
  args: { open: { fileId: "file_5", status: "ready", content: null } },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download" }));
    await expect(args.onDownload).toHaveBeenCalledWith(files[4]);
  },
};

export const DownloadFailed: Story = {
  args: { onDownload: fn(() => Promise.reject(new Error("offline"))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Download checkout-brief.pdf" }));
    await expect(await canvas.findByText(/Couldn't download checkout-brief.pdf/)).toBeVisible();
  },
};

/** Long names keep their ending, which says what kind of file it is. */
export const Narrow: Story = {
  args: {
    files: [
      {
        id: "file_1",
        filename: "2026-12-spring-campaign-checkout-and-returns-brief-final-v4.pdf",
        byteSize: 24_900_000,
      },
      ...files.slice(1),
    ],
  },
  decorators: [
    (Story) => (
      <div className="h-140 w-48">
        <Story />
      </div>
    ),
  ],
};
