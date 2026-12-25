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

import { projectCaptureUploadsFixture, projectCapturesFixture } from "./captures.fixture";
import { CapturesSection } from "./captures-section";

const meta = {
  title: "Packages/Screenshots/Managing captures/Captures Section",
  component: CapturesSection,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    captures: projectCapturesFixture,
    truncated: false,
    canManage: true,
    isLoading: false,
    isError: false,
    onRetry: fn(),
    search: "",
    onSearchChange: fn(),
    uploads: [],
    onUploadFiles: fn(),
    onClearUploads: fn(),
    onOpenBindings: fn(),
    onOpenVideo: fn(),
    onDelete: fn(async () => {}),
    isDeleting: false,
  },
} satisfies Meta<typeof CapturesSection>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One card per screen, with its sizes and variants. */
export const Populated: Story = {
  play: async ({ canvas, args }) => {
    await expect(canvas.getByRole("heading", { name: /HTML previews/ })).toBeInTheDocument();
    // The three captures of one story are one card with viewport and variant choices.
    await expect(canvas.getAllByText("Checkout / Button")).toHaveLength(1);
    await userEvent.click(canvas.getByRole("button", { name: "375×812" }));
    await expect(canvas.getByText("2 nodes need a string")).toBeInTheDocument();
    await userEvent.click(canvas.getByText("2 nodes need a string"));
    await expect(args.onOpenBindings).toHaveBeenCalled();
    await expect(canvas.getByText("Last upload was refused")).toBeInTheDocument();
    await expect(canvas.getByText("and 1 more problem")).toBeInTheDocument();
  },
};

/** People who can't manage previews only look at them. */
export const ReadOnly: Story = { args: { canManage: false } };

/** Previews on their way, and why one failed. */
export const Uploading: Story = { args: { uploads: projectCaptureUploadsFixture } };

/** No previews yet, with how to add them. */
export const Empty: Story = {
  args: { captures: [] },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No HTML previews or videos yet")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: /Upload preview/ })).toBeInTheDocument();
  },
};

/** No previews yet, for people who can't add them. */
export const EmptyReadOnly: Story = {
  args: { captures: [], canManage: false },
  play: async ({ canvas }) => {
    // Image-only projects show nothing extra to people who cannot upload.
    await expect(canvas.queryByRole("heading", { name: /HTML previews/ })).toBeNull();
  },
};

/** The previews are loading. */
export const Loading: Story = { args: { captures: [], isLoading: true } };
