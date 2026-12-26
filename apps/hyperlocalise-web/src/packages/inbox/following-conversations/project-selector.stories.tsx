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

import { ProjectSelector } from "./project-selector";

const meta = {
  title: "Packages/Inbox/Following conversations/Project selector",
  component: ProjectSelector,
  parameters: { layout: "padded" },
  args: {
    projects: [
      { id: "project_website", name: "Website", source: "native" },
      { id: "project_mobile", name: "Mobile app", source: "native" },
    ],
    projectsIsError: false,
    projectsIsLoading: false,
    selectedProjectId: "project_website",
    onSelectProject: fn(),
  },
} satisfies Meta<typeof ProjectSelector>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /Website/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Mobile app/ }));
    await expect(args.onSelectProject).toHaveBeenCalledWith("project_mobile");
  },
};

/** A conversation keeps the project it started with. */
export const Locked: Story = { args: { locked: true } };
