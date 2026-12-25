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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import { storyTeam, storyTeamMember } from "./managing-team.fixture";
import { MyTeam } from "./my-team";

const meta = {
  title: "Packages/Workspace/Managing team/MyTeam",
  component: MyTeam,
  tags: ["autodocs"],
  parameters: { layout: "fullscreen", pageText: { disable: true } },
  args: {
    team: storyTeam,
    onInvite: fn(async () => "user_4"),
    onRemove: fn(async () => {}),
    onReload: fn(async () => {}),
  },
} satisfies Meta<typeof MyTeam>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Keeps the team in memory, as the app does with the server's answer. */
const WithSavedChanges: Story["render"] = function WithSavedChanges(args) {
  const [team, setTeam] = useState(storyTeam);
  return (
    <MyTeam
      {...args}
      team={team}
      onInvite={async ({ email }) => {
        const invited = storyTeamMember("user_4", email, { email, isInvited: true });
        setTeam((current) => ({ ...current, members: [...current.members, invited] }));
        return invited.id;
      }}
      onRemove={async ({ id }) => {
        setTeam((current) => ({
          ...current,
          members: current.members.filter((member) => member.id !== id),
        }));
      }}
    />
  );
};

async function askToRemove(canvas: ReturnType<typeof within>) {
  await userEvent.click((await canvas.findAllByRole("button", { name: "Remove" }))[0]!);
  return within(await screen.findByRole("alertdialog", { name: "Remove Lena Vogel?" }));
}

export const Default: Story = {};

/** People say when they are away or have time on their own My jobs page. */
export const WhoIsAway: Story = {
  args: {
    team: {
      ...storyTeam,
      members: storyTeam.members.map((member, index) =>
        index === 1
          ? {
              ...member,
              availability: [
                {
                  id: "period_1",
                  kind: "away" as const,
                  startsOn: "2026-12-28",
                  endsOn: "2027-01-02",
                  isNow: false,
                },
              ],
            }
          : member,
      ),
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText(/^Away Dec 28/)).toBeVisible();
  },
};

export const Loading: Story = { args: { team: undefined } };

export const LoadFailed: Story = {
  args: { team: undefined, loadError: "Only a manager of this team can see it." },
};

/** A new team has only its manager. */
export const OnlyYou: Story = {
  args: { team: { ...storyTeam, members: storyTeam.members.slice(0, 1) } },
};

export const Remove: Story = {
  tags: ["!autodocs"],
  play: async ({ canvas }) => {
    const dialog = await askToRemove(canvas);
    await expect(dialog.getByRole("button", { name: "Remove from team" })).toBeEnabled();
  },
};

/** The question stays open and says why. */
export const RemoveFailed: Story = {
  tags: ["!autodocs"],
  args: {
    onRemove: fn(() => Promise.reject(new Error("Only a manager of this team can remove people."))),
  },
  play: async ({ canvas }) => {
    const dialog = await askToRemove(canvas);
    await userEvent.click(dialog.getByRole("button", { name: "Remove from team" }));
    const alert = await dialog.findByRole("alert");
    await expect(alert).toHaveTextContent("Couldn't remove them from the team");
    await expect(alert).toHaveTextContent("Only a manager of this team can remove people.");
  },
};

export const Removed: Story = {
  tags: ["!autodocs"],
  render: WithSavedChanges,
  play: async ({ canvas }) => {
    const dialog = await askToRemove(canvas);
    await userEvent.click(dialog.getByRole("button", { name: "Remove from team" }));
    const removed = await canvas.findByText("Removed");
    await waitFor(() => expect(removed).toBeVisible());
    await expect(canvas.getByText("Lena Vogel")).toBeInTheDocument();
  },
};

export const Invited: Story = {
  tags: ["!autodocs"],
  render: WithSavedChanges,
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Invite person" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox"), "noor.haddad");
    await userEvent.keyboard("{Enter}");
    await expect(await dialog.findByText(/^Enter one email address/)).toBeInTheDocument();
    await userEvent.type(dialog.getByRole("textbox"), "@example.com");
    await userEvent.keyboard("{Enter}");
    const sent = await canvas.findByText("Invitation sent");
    await waitFor(() => expect(sent).toBeVisible());
  },
};

export const InvitePerson: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Invite person" }));
    await expect(await screen.findByRole("dialog")).toBeInTheDocument();
  },
};
