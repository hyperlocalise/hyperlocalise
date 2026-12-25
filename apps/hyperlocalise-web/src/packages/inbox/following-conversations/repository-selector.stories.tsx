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

import { repositoriesFixture } from "./conversations.fixture";
import { RepositorySelector } from "./repository-selector";

const meta = {
  title: "Packages/Inbox/Following conversations/Repository selector",
  component: RepositorySelector,
  parameters: { layout: "padded" },
  args: {
    repositories: repositoriesFixture,
    repositoriesIsError: false,
    repositoriesIsLoading: false,
    selectedRepositoryKeys: [repositoriesFixture[0]!.selectionKey],
    onSelectedRepositoryKeysChange: fn(),
  },
} satisfies Meta<typeof RepositorySelector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button"));
    await userEvent.click(await screen.findByRole("menuitemcheckbox", { name: /mobile-app/ }));
    await expect(args.onSelectedRepositoryKeysChange).toHaveBeenCalledWith([
      repositoriesFixture[0]!.selectionKey,
      repositoriesFixture[1]!.selectionKey,
    ]);
  },
};

export const Loading: Story = { args: { repositoriesIsLoading: true } };
