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
import type { ComponentProps } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { AddTeamMemberDialog } from "./add-team-member-dialog";
import { memberDirectoryFixture } from "./teams.fixture";

const manyPeople = [
  "aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com",
  "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
  "jo@example.com",
  ...Array.from({ length: 21 }, (_, index) => `linguist.${index + 1}@example.com`),
].map((email, index) => ({ workosUserId: `user_${index + 100}`, email }));

type NewMember = Parameters<ComponentProps<typeof AddTeamMemberDialog>["onAdd"]>[0];

const meta = {
  title: "Packages/Workspace/Organizing teams/Add member",
  component: AddTeamMemberDialog,
  parameters: {
    layout: "centered",
  },
  args: {
    open: true,
    assignableMembers: memberDirectoryFixture,
    onOpenChange: fn(),
    onAdd: fn(async (_input: NewMember) => {}),
    onAdded: fn(),
    onRetry: fn(),
  },
} satisfies Meta<typeof AddTeamMemberDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const person = (email: string) => screen.findByRole("checkbox", { name: new RegExp(email) });

export const AddsSeveralPeople: Story = {
  play: async ({ args }) => {
    await expect(await screen.findByRole("button", { name: "Add member" })).toBeDisabled();
    await userEvent.click(await person("sam@example.com"));
    await userEvent.click(await person("lee@example.com"));
    await userEvent.click(screen.getByRole("button", { name: "Add 2 members" }));
    await waitFor(() => expect(args.onAdded).toHaveBeenCalledWith(["user_004", "user_005"]));
    await expect(args.onAdd).toHaveBeenCalledWith(
      expect.objectContaining({ workosUserId: "user_005", role: "member" }),
    );
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};

export const SomeAreNotAdded: Story = {
  args: {
    onAdd: fn(async ({ workosUserId }: NewMember) => {
      if (workosUserId === "user_005") throw new Error("This person has left the workspace.");
    }),
  },
  play: async ({ args }) => {
    await userEvent.click(await person("sam@example.com"));
    await userEvent.click(await person("lee@example.com"));
    await userEvent.click(screen.getByRole("button", { name: "Add 2 members" }));
    await expect(await screen.findByText("Couldn't add 1 person to the team")).toBeInTheDocument();
    await expect(screen.getByText(/has left the workspace/)).toBeInTheDocument();
    await expect(args.onAdded).toHaveBeenCalledWith(["user_004"]);
    await expect(await person("lee@example.com")).toBeChecked();
    await expect(await person("sam@example.com")).not.toBeChecked();
  },
};

export const ManyPeopleOnAVendorTeam: Story = {
  args: { assignableMembers: manyPeople, isVendorTeam: true },
  play: async () => {
    await userEvent.click(await person("jo@example.com"));
    const search = screen.getByRole("searchbox", { name: "Search by email" });
    await userEvent.type(search, "fitz");
    await expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.click(await person("bartholomew"));
    await userEvent.clear(search);
    await userEvent.type(search, "nobody-here");
    await expect(await screen.findByText("Nobody found")).toBeInTheDocument();
    await userEvent.clear(search);
    await expect(await person("jo@example.com")).toBeChecked();
    await expect(screen.getByRole("button", { name: "Add 2 members" })).toBeEnabled();
  },
};

export const NoAssignableMembers: Story = {
  args: {
    assignableMembers: [],
  },
  play: async () => {
    await expect(
      await screen.findByText("Everyone in this workspace is already on the team."),
    ).toBeInTheDocument();
  },
};

export const LoadingPeople: Story = {
  args: { assignableMembers: [], isLoading: true },
};

export const PeopleFailToLoad: Story = {
  args: { assignableMembers: [], loadError: "Couldn't load the people of this workspace." },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: /try again|retry/i }));
    await expect(args.onRetry).toHaveBeenCalled();
  },
};
