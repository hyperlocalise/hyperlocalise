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
import { expect, fn, screen } from "storybook/test";

import { MemoryHeader, UnreadMemoryHeader } from "./memory-header";

const meta = {
  title: "Packages/Memories/Viewing memories/Header",
  component: MemoryHeader,
  args: {
    memory: {
      name: "Product UI",
      description: "Buttons, menus and errors of the web app.",
      isExternal: false,
      isLive: false,
      entryCount: 4200,
      projectCount: 3,
      localeCoverage: ["en-US", "fr-FR", "ja-JP"],
    },
    can: { edit: true, replace: true, delete: true },
    links: {
      list: <a href="#memories" />,
      align: <a href="#align" />,
      analysis: <a href="#analysis" />,
      settings: <a href="#settings" />,
    },
    onOpenDialog: fn(),
  },
} satisfies Meta<typeof MemoryHeader>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add entry" }));
    await expect(args.onOpenDialog).toHaveBeenCalledWith("add-entry");
    await userEvent.click(canvas.getByRole("button", { name: "More translation memory actions" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Find and replace/ }));
    await expect(args.onOpenDialog).toHaveBeenCalledWith("find-replace");
  },
};

/** People can only read it, so it has no menu. */
export const LiveFromTms: Story = {
  args: {
    memory: {
      ...meta.args.memory,
      description: "",
      isExternal: true,
      isLive: true,
      entryCount: null,
    },
    can: { edit: false, replace: false, delete: false },
  },
};

/** The TMS could not be reached, so not even the name is known. */
export const Unread: Story = {
  render: () => <UnreadMemoryHeader listLink={<a href="#memories" />} />,
};
