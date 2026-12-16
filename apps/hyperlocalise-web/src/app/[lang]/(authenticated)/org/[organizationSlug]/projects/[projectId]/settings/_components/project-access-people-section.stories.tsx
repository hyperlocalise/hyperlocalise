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
import { expect } from "storybook/test";

import { ProjectAccessPeopleSection } from "./project-people-panel";

const meta = {
  title: "App/Project settings/Everyone with access",
  component: ProjectAccessPeopleSection,
  decorators: [
    (Story) => (
      <div className="w-[768px] bg-background p-6">
        <Story />
      </div>
    ),
  ],
  args: {
    isPending: false,
    error: null,
    people: [
      {
        workosUserId: "user_ada",
        email: "ada@example.com",
        firstName: "Ada",
        lastName: "Lovelace",
        avatarUrl: null,
        workspaceRole: "admin",
        access: [{ kind: "workspace_role", locales: [] }],
      },
      {
        workosUserId: "user_alan",
        email: "alan@example.com",
        firstName: "Alan",
        lastName: "Turing",
        avatarUrl: null,
        workspaceRole: "developer",
        access: [{ kind: "owning_team", teamName: "Product", locales: ["fr", "de"] }],
      },
      {
        workosUserId: "user_marie",
        email: "marie@example.com",
        firstName: "Marie",
        lastName: "Dupont",
        avatarUrl: null,
        workspaceRole: "reviewer",
        access: [{ kind: "direct_grant", role: "reviewer", locales: ["fr"] }],
      },
      {
        workosUserId: "user_jonas",
        email: "jonas@example.com",
        firstName: null,
        lastName: null,
        avatarUrl: null,
        workspaceRole: "translator",
        access: [{ kind: "team_grant", teamName: "DACH", role: "translator", locales: ["de"] }],
      },
    ],
  },
} satisfies Meta<typeof ProjectAccessPeopleSection>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("4 people")).toBeInTheDocument();
    await expect(canvas.getByText("Product · owning team")).toBeInTheDocument();
    await expect(canvas.getByText("Shared with DACH · Translator")).toBeInTheDocument();
  },
};
