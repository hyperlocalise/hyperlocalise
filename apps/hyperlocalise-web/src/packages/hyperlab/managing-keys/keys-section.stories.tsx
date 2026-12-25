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

import { hyperlabProductionKey } from "@/packages/hyperlab/showing-pages/hyperlab.fixture";
import {
  failedToLoad,
  loaded,
  stillLoading,
} from "@/packages/hyperlab/showing-pages/loaded.fixture";

import { HyperlabKeysSection } from "./keys-section";

const meta = {
  title: "Packages/Hyperlab/Managing keys/HyperlabKeysSection",
  component: HyperlabKeysSection,
  tags: ["autodocs"],
  args: {
    keys: loaded([
      hyperlabProductionKey,
      {
        ...hyperlabProductionKey,
        id: "key-2",
        name: "Old website",
        keyPrefix: "hlk_old",
        revokedAt: "2026-09-10T08:00:00.000Z",
      },
    ]),
    canWrite: true,
    onCreate: fn(),
    onRevoke: fn(async () => {}),
    onReload: fn(async () => {}),
    flagsLink: <a href="#flags">Flags</a>,
  },
} satisfies Meta<typeof HyperlabKeysSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Revoke Production website" })).toBeEnabled();
  },
};

export const ReadOnly: Story = {
  args: { canWrite: false },
  play: async ({ canvas }) => {
    await expect(
      canvas.queryByRole("button", { name: "Revoke Production website" }),
    ).not.toBeInTheDocument();
  },
};

export const NoKeys: Story = {
  args: { keys: loaded([]) },
  play: async ({ canvas, userEvent, args }) => {
    await expect(canvas.getByText("No Hyperlab keys yet")).toBeInTheDocument();
    await userEvent.click(canvas.getByRole("button", { name: "Create Hyperlab key" }));
    await expect(args.onCreate).toHaveBeenCalled();
  },
};

export const Loading: Story = {
  args: { keys: stillLoading() },
};

export const CouldNotLoad: Story = {
  args: { keys: failedToLoad() },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
  },
};
