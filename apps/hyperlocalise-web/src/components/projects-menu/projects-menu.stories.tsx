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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent } from "storybook/test";

import { ProjectsMenu } from "./projects-menu";

const meta = {
  title: "Components/Projects Menu",
  component: ProjectsMenu,
  tags: ["autodocs"],
  args: {
    name: "Projects",
    placeholder: "Assign to projects",
    projects: [
      { id: "checkout", name: "Checkout" },
      { id: "help", name: "Help centre" },
      { id: "marketing", name: "Marketing site" },
    ],
    value: [],
    onValueChange: fn(),
  },
  render: function Projects(args) {
    const [value, setValue] = useState(args.value);
    return <ProjectsMenu {...args} value={value} onValueChange={setValue} />;
  },
} satisfies Meta<typeof ProjectsMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    const field = canvas.getByRole("button", { name: "Projects: Assign to projects" });
    await userEvent.click(field);
    await userEvent.click(await screen.findByRole("option", { name: /Checkout/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Marketing site/ }));
    await expect(field).toHaveAccessibleName("Projects: Checkout, Marketing site");
  },
};

export const NotLoaded: Story = { args: { projects: [], onRetry: fn() } };
