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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { ProjectSharingPanel } from "./project-sharing-panel";

const meta = {
  title: "Packages/Projects/Sharing projects/People",
  component: ProjectSharingPanel,
  args: {
    sharing: {
      owningTeam: { id: "team_1", name: "Core translators" },
      owningTeamLocales: ["fr-FR"],
      targetLocales: ["fr-FR", "sv-SE", "da-DK", "pt-PT"],
      grants: [
        {
          id: "grant_team",
          principal: { kind: "team", teamId: "team_2", teamName: "Nordic linguists" },
          role: "translator",
          locales: ["sv-SE", "da-DK"],
        },
        {
          id: "grant_ines",
          principal: {
            kind: "user",
            workosUserId: "user_4",
            email: "ines@example.com",
            firstName: "Inês",
            lastName: "Vasconcelos",
          },
          role: "reviewer",
          locales: [],
        },
      ],
    },
    isLoading: false,
    cannotManage: false,
    loadError: null,
    choices: {
      teams: [
        { id: "team_1", name: "Core translators", isVendor: false },
        { id: "team_3", name: "Agency reviewers", isVendor: false },
      ],
      people: [{ workosUserId: "user_9", email: "noor.haddad@example.com" }],
      isLoading: false,
    },
    ownEmail: "ines@example.com",
    renderTeamLink: (teamId, props) => <a href={`#${teamId}`} {...props} />,
    onRetry: fn(),
    onReload: fn(async () => {}),
    onShareOpenChange: fn(),
    onSaveOwningTeamLocales: fn(async () => {}),
    onAddGrant: fn(async () => ({ id: "grant_new" })),
    onChangeGrant: fn(async (id: string) => ({ id })),
    onRemoveGrant: fn(async () => {}),
  },
} satisfies Meta<typeof ProjectSharingPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The team that owns the project can't be chosen. */
export const Shared: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Share project" }));
    await expect(args.onShareOpenChange).toHaveBeenCalledWith(true);
    const dialog = within(await screen.findByRole("dialog", { name: "Share project" }));
    await userEvent.click(dialog.getByRole("button", { name: /^Share with/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Agency reviewers/ }));
    await expect(screen.queryByRole("option", { name: /Core translators/ })).toBeNull();
    await userEvent.click(dialog.getByRole("button", { name: "Share project" }));
    await expect(args.onAddGrant).toHaveBeenCalledWith({
      principalKind: "team",
      principalId: "team_3",
      role: "translator",
      locales: [],
    });
  },
};

/** Other people's access comes back with Undo. */
export const Removed: Story = {
  play: async ({ args, canvas }) => {
    const row = canvas.getByText("Nordic linguists").closest("li")!;
    await userEvent.click(within(row).getByRole("button", { name: "Remove" }));
    await expect(args.onRemoveGrant).toHaveBeenCalledWith("grant_team");
    await userEvent.click(await within(row).findByRole("button", { name: /^Undo/ }));
    await expect(args.onAddGrant).toHaveBeenCalledWith({
      principalKind: "team",
      principalId: "team_2",
      role: "translator",
      locales: ["sv-SE", "da-DK"],
    });
  },
};

export const NotManager: Story = { args: { sharing: undefined, cannotManage: true } };

export const Loading: Story = { args: { sharing: undefined, isLoading: true } };

export const LoadFailed: Story = {
  args: { sharing: undefined, loadError: "Couldn't load who has access" },
};
