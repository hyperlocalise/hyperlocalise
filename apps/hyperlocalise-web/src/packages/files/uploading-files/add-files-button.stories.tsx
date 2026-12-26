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

import { AddFilesButton } from "./add-files-button";

const meta = {
  title: "Packages/Files/Uploading files/Add Files Button",
  component: AddFilesButton,
  parameters: { layout: "padded" },
  args: { accept: ".json,.xliff", onAddFiles: fn() },
} satisfies Meta<typeof AddFilesButton>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, canvasElement }) => {
    await expect(canvas.getByRole("button", { name: "Add files" })).toBeEnabled();
    const input = canvasElement.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error("file input missing");
    const files = [new File(["{}"], "home.json"), new File(["{}"], "pricing.json")];
    await userEvent.upload(input, files, { pointerEventsCheck: 0 });
    await expect(args.onAddFiles).toHaveBeenCalledWith(files);
  },
};

export const WhileUploading: Story = { args: { disabled: true } };
