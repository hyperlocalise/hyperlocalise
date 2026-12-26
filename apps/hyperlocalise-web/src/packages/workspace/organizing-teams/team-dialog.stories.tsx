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

import { createEmptyTeamForm, createTeamFormFromSummary } from "./team-form";
import { createTeamSummary } from "./teams.fixture";
import { TeamDialog } from "./team-dialog";

const meta = {
  title: "Packages/Workspace/Organizing teams/Team dialog",
  component: TeamDialog,
  parameters: {
    layout: "centered",
  },
  args: {
    open: true,
    isSaving: false,
    onOpenChange: fn(),
    onSubmit: fn(),
  },
} satisfies Meta<typeof TeamDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Create: Story = {
  args: {
    mode: "create",
    title: "Create team",
    description: "Teams group workspace members and scope which projects they can access.",
    initialValues: createEmptyTeamForm(),
  },
  play: async () => {
    await expect(await screen.findByRole("dialog", { name: "Create team" })).toBeInTheDocument();
    await expect(await screen.findByLabelText("Name")).toBeInTheDocument();
  },
};

export const Vendor: Story = {
  args: {
    mode: "create",
    title: "Create team",
    description: "Teams group workspace members and scope which projects they can access.",
  },
  play: async ({ args, userEvent }) => {
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Name" }),
      "Nordic Language Lab",
    );
    await expect(screen.getByRole("textbox", { name: "Slug" })).toHaveValue("nordic-language-lab");
    await userEvent.click(screen.getByRole("button", { name: /^Team type:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Vendor team/ }));
    await screen.findByText(/A vendor team can't be changed back later/);
    await userEvent.click(screen.getByRole("button", { name: "Create team" }));
    await expect(args.onSubmit).toHaveBeenCalledWith({
      name: "Nordic Language Lab",
      slug: "nordic-language-lab",
      isVendor: true,
    });
  },
};

export const Edit: Story = {
  args: {
    mode: "edit",
    title: "Edit team",
    description: "Update the team name or slug used for project scoping.",
    initialValues: createTeamFormFromSummary(createTeamSummary()),
  },
};

export const Saving: Story = {
  args: {
    mode: "create",
    title: "Create team",
    description: "Teams group workspace members and scope which projects they can access.",
    initialValues: createEmptyTeamForm(),
    isSaving: true,
  },
};
