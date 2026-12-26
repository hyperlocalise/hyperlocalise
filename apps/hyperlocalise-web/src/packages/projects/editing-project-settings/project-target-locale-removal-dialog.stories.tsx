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

import { ProjectTargetLocaleRemovalDialog } from "./project-target-locale-removal-dialog";

const meta = {
  title: "Packages/Projects/Editing project settings/Language removal",
  component: ProjectTargetLocaleRemovalDialog,
  args: {
    removedLocales: ["ja-JP", "ar"],
    onCancel: fn(),
    onConfirm: fn(),
  },
} satisfies Meta<typeof ProjectTargetLocaleRemovalDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async () => {
    await expect(await screen.findByRole("alertdialog")).toHaveTextContent(
      /Japanese \(Japan\).*Arabic/,
    );
  },
};
