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

import { ProjectSettingsNav } from "./project-settings-nav";

const meta = {
  title: "Packages/Projects/Editing project settings/Navigation",
  component: ProjectSettingsNav,
  args: {
    visibleItems: new Set([
      "general",
      "style-guide",
      "locales",
      "people",
      "issue-templates",
      "issue-columns",
      "content-editor",
      "translation-memories",
      "repositories",
      "sync",
      "cli",
    ] as const),
    activeItem: "general",
    dirtyItems: new Set(["locales"] as const),
    onSelect: fn(),
  },
} satisfies Meta<typeof ProjectSettingsNav>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { current: "page" })).toHaveTextContent("General");
    await userEvent.click(canvas.getByRole("button", { name: /^People/ }));
    await expect(args.onSelect).toHaveBeenCalledWith("people");
  },
};

/** A project of a connected TMS, for someone who can't change its queries. */
export const FewSections: Story = {
  args: { visibleItems: new Set(["general", "locales"] as const), dirtyItems: new Set() },
};
