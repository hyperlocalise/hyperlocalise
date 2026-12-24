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
import { http, HttpResponse } from "msw";
import { expect, screen, userEvent, within } from "storybook/test";

import type { VendorTeamMember } from "@/lib/go-svc/go-svc-member-api";

import { VendorTeamPageContent } from "./vendor-team-page-content";

const BASE = "*/v1/orgs/:organizationSlug/vendor-team/members";

function member(
  workosUserId: string,
  displayName: string,
  values: Partial<VendorTeamMember> = {},
): VendorTeamMember {
  const [firstName = null, lastName = null] = displayName.split(" ");
  return {
    workosUserId,
    email: `${displayName.toLowerCase().replace(" ", ".")}@example.com`,
    firstName,
    lastName,
    displayName,
    role: "translator",
    teamRole: "member",
    status: "active",
    isCurrentUser: false,
    canRemove: true,
    createdAt: "2026-11-03T09:00:00.000Z",
    ...values,
  };
}

const meta = {
  title: "App/My team/Page",
  component: VendorTeamPageContent,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/my-team" } },
    msw: {
      handlers: [
        http.get(BASE, () =>
          HttpResponse.json({
            team: { id: "team_1", name: "Lingua Partners" },
            members: [
              member("user_1", "Ana Souza", {
                teamRole: "manager",
                isCurrentUser: true,
                canRemove: false,
              }),
              member("user_2", "Lena Vogel", { role: "reviewer" }),
              member("user_3", "Marc Petit", { status: "invited" }),
            ],
            roles: ["translator", "reviewer"],
          }),
        ),
        http.delete(`${BASE}/:workosUserId`, () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only a manager of this team can remove people." },
            { status: 403 },
          ),
        ),
      ],
    },
  },
  args: { organizationSlug: "acme" },
} satisfies Meta<typeof VendorTeamPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

async function askToRemove(canvas: ReturnType<typeof within>) {
  await userEvent.click((await canvas.findAllByRole("button", { name: "Remove" }))[0]!);
  return within(await screen.findByRole("alertdialog", { name: "Remove Lena Vogel?" }));
}

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Lena Vogel")).toBeInTheDocument();
  },
};

export const Remove: Story = {
  play: async ({ canvas }) => {
    const dialog = await askToRemove(canvas);
    await expect(dialog.getByRole("button", { name: "Remove from team" })).toBeEnabled();
  },
};

/** The question stays open and says why. */
export const RemoveFailed: Story = {
  play: async ({ canvas }) => {
    const dialog = await askToRemove(canvas);
    await userEvent.click(dialog.getByRole("button", { name: "Remove from team" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Couldn't remove them from the team",
    );
  },
};
