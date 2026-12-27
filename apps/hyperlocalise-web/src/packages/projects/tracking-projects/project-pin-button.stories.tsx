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
import { useState } from "react";
import { expect } from "storybook/test";

import { ProjectPinButton } from "./project-pin-button";

const project = { id: "marketing", name: "Marketing Site" };

const meta = {
  title: "Packages/Projects/Tracking projects/Pin button",
  component: ProjectPinButton,
  args: { project, pinning: { lastPinnedId: null, onPin: () => undefined } },
  render: function PinStory(args) {
    const [isPinned, setIsPinned] = useState(args.project.isPinned === true);
    return (
      <ProjectPinButton
        project={{ ...args.project, isPinned }}
        pinning={{ lastPinnedId: null, onPin: (_project, next) => setIsPinned(next) }}
      />
    );
  },
} satisfies Meta<typeof ProjectPinButton>;

export default meta;
type Story = StoryObj<typeof meta>;

/** It says whether the project is pinned, and keeps its name. */
export const Default: Story = {
  play: async ({ canvas, userEvent }) => {
    const button = canvas.getByRole("button", { name: "Pin Marketing Site" });
    await expect(button).toHaveAttribute("aria-pressed", "false");
    await userEvent.click(button);
    await expect(button).toHaveAttribute("aria-pressed", "true");
  },
};

export const Pinned: Story = { args: { project: { ...project, isPinned: true } } };
