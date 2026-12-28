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

import type { InviteTeam } from "./members";

import { askAdminFixture, planLimitFixture } from "@/components/ui/plan-limit.fixture";
import { InviteMemberDialog, type InviteMemberInput } from "./invite-member-dialog";

function createTeam(id: string, name: string): InviteTeam {
  return {
    id,
    name,
  };
}

const meta = {
  title: "Packages/Workspace/Managing members/Invite",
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
    seesEveryTeam: (role) => role === "admin" || role === "localization_manager",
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

export const MorePeopleThanSeats: Story = {
  args: { seats: planLimitFixture() },
  play: async () => {
    await expect(await screen.findByText("1 of 5 seats left")).toBeInTheDocument();
    await userEvent.type(await emails(), "mina@example.com, otto@example.com");
    await expect(
      screen.getByText("Only 1 of these 2 people fits in the plan. The others stay in this box."),
    ).toBeInTheDocument();
  },
};

export const NoSeatsLeft: Story = {
  args: { seats: planLimitFixture({ used: 5 }) },
  play: async ({ args }) => {
    await expect(await screen.findByText("No seats left on Starter")).toBeInTheDocument();
    await expect(screen.getByRole("link", { name: "Change plan" })).toBeInTheDocument();
    await userEvent.type(await emails(), "mina@example.com{Control>}{Enter}{/Control}");
    await expect(args.onInvite).not.toHaveBeenCalled();
  },
};

export const AnAdminWasAsked: Story = {
  args: {
    seats: planLimitFixture(
      { used: 5 },
      askAdminFixture({ askedAt: new Date(Date.now() - 2 * 60_000).toISOString() }),
    ),
  },
  play: async () => {
    await expect(await screen.findByText(/Mina Chen was asked/)).toBeInTheDocument();
    await expect(screen.queryByRole("button", { name: "Cancel" })).not.toBeInTheDocument();
  },
};
