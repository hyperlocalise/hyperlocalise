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
import { expect } from "storybook/test";

import { Box } from "./layout/box";
import { UploadDropzone } from "./upload-dropzone";

const meta = {
  title: "UI/UploadDropzone",
  component: UploadDropzone,
  tags: ["autodocs"],
  args: {
    disabled: false,
    compact: false,
    wide: false,
    onUpload: async (file, onSent) => {
      for (const part of [0.3, 0.6, 1]) {
        onSent(file.size * part, file.size);
        await new Promise((resolve) => {
          window.setTimeout(resolve, 300);
        });
      }
    },
  },
  decorators: [
    (Story) => (
      <Box display="flex" alignX="center" background="muted" borderRadius="large" padding="4u">
        <Story />
      </Box>
    ),
  ],
} satisfies Meta<typeof UploadDropzone>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It checks the type and size, and shows the upload as it runs. */
export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /^Drag a file here/ })).toBeInTheDocument();
    await expect(canvas.getByText("Up to 5 MB")).toBeInTheDocument();
  },
};

/** `wide` fills a side panel. The texts say what this place takes. */
export const VisualContext: Story = {
  args: {
    wide: true,
    accept: "image/png,image/jpeg,image/webp",
    maxMb: 10,
    idleTitle: "Drag a screenshot here",
    dropTitle: "Drop to upload",
    hint: "PNG, JPEG, or WebP · up to 10 MB",
    tooBigTitle: "Screenshots must be 10 MB or smaller.",
    invalidTitle: "Screenshots must be PNG, JPEG, or WebP.",
    failedTitle: "Couldn't upload the screenshot.",
  },
  decorators: [
    (Story) => (
      <div className="w-[320px] rounded-xl border border-border bg-background p-3.5">
        <Story />
      </div>
    ),
  ],
  play: async ({ canvas }) => {
    await expect(
      canvas.getByRole("button", { name: /^Drag a screenshot here/ }),
    ).toBeInTheDocument();
  },
};

/** `compact` when there are screenshots already. */
export const Compact: Story = {
  args: {
    ...VisualContext.args,
    compact: true,
  },
  decorators: VisualContext.decorators,
};
