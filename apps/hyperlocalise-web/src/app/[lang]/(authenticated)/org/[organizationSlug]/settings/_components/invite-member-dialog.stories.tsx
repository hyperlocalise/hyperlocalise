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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import type { TeamSummaryRow } from "../teams/_components/teams-api";

import { InviteMemberDialog, type InviteMemberInput } from "./invite-member-dialog";

function createTeam(id: string, name: string): TeamSummaryRow {
  return {
    id,
    slug: id,
    name,
    isVendor: false,
    aiDisabled: false,
    memberCount: 3,
    currentUserRole: "manager",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
}

const meta = {
  title: "App/Members/InviteMemberDialog",
  component: InviteMemberDialog,
  parameters: {
    layout: "centered",
  },
  args: {
    open: true,
    assignableRoles: [
      "admin",
      "localization_manager",
      "developer",
      "reviewer",
      "translator",
      "member",
    ],
    teams: [
      createTeam("default", "Default team"),
      createTeam("nordics", "Nordic languages and regional quality review, Copenhagen office"),
    ],
    defaultTeamId: "default",
    isLoadingTeams: false,
    teamsLoadError: null,
    onOpenChange: fn(),
    onInvite: fn(async (_input: InviteMemberInput) => {}),
    onInvited: fn(),
  },
} satisfies Meta<typeof InviteMemberDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

const emails = () => screen.findByRole("textbox", { name: "Email addresses" });

export const InvitesOnePerson: Story = {
  play: async ({ args }) => {
    await userEvent.type(await emails(), "mina@example.com");
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await waitFor(() => expect(args.onInvited).toHaveBeenCalledWith(["mina@example.com"]));
    await expect(args.onInvite).toHaveBeenCalledWith({
      email: "mina@example.com",
      role: "member",
      teamId: "default",
    });
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};

export const InvitesSeveralToAnotherTeam: Story = {
  play: async ({ args }) => {
    await userEvent.type(await emails(), "mina@example.com, otto@example.com");
    await userEvent.click(screen.getByRole("button", { name: /^Team:/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Nordic languages/ }));
    await userEvent.click(await screen.findByRole("button", { name: "Send 2 invitations" }));
    await waitFor(() =>
      expect(args.onInvited).toHaveBeenCalledWith(["mina@example.com", "otto@example.com"]),
    );
    await expect(args.onInvite).toHaveBeenCalledWith({
      email: "otto@example.com",
      role: "member",
      teamId: "nordics",
    });
  },
};

export const SomeAreNotInvited: Story = {
  args: {
    onInvite: fn(async ({ email }: InviteMemberInput) => {
      if (email.startsWith("aleksandra")) throw new Error("They are already in this workspace.");
    }),
  },
  play: async ({ args }) => {
    await userEvent.type(
      await emails(),
      "mina@example.com, aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com",
    );
    await userEvent.click(screen.getByRole("button", { name: "Send 2 invitations" }));
    await expect(await screen.findByText("Couldn't invite 1 person")).toBeInTheDocument();
    await expect(await emails()).toHaveValue(
      "aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com",
    );
    await expect(args.onInvited).toHaveBeenCalledWith(["mina@example.com"]);
  },
};

export const SaysWhatIsNotAnEmail: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Send invitation" }));
    await expect(await screen.findByText("Enter an email address.")).toBeInTheDocument();
    await userEvent.type(await emails(), "mina@example.com, otto@, lee");
    await userEvent.click(screen.getByRole("button", { name: "Send invitation" }));
    await expect(
      await screen.findByText("otto@ and lee can't be an email address."),
    ).toBeInTheDocument();
    await expect(args.onInvite).not.toHaveBeenCalled();
  },
};

export const RolesThatSeeEveryTeam: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("combobox", { name: "Role" }));
    await userEvent.click(await screen.findByRole("option", { name: /^Admin/ }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /^Team:/ })).not.toBeInTheDocument(),
    );
  },
};

export const TeamsFailToLoad: Story = {
  args: { teams: [], defaultTeamId: "", teamsLoadError: "Couldn't load teams." },
  play: async () => {
    await expect(await screen.findByText("Couldn't load teams.")).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Send invitation" })).toBeDisabled();
  },
};
