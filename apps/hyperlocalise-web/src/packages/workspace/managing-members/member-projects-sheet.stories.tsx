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

import { MemberProjectList, MemberProjectsSheet } from "./member-projects-sheet";
import type { MembersListMember } from "./members";

const alan: MembersListMember = {
  workosUserId: "user_alan",
  email: "alan@example.com",
  displayName: "Alan Turing",
  avatarUrl: null,
  role: "developer",
  isCurrentUser: false,
  status: "active",
};

const meta = {
  title: "Packages/Workspace/Managing members/Projects of a member",
  component: MemberProjectList,
  decorators: [
    (Story) => (
      <div className="flex w-[520px] flex-col gap-4 border border-border bg-background p-6">
        <Story />
      </div>
    ),
  ],
  args: {
    renderProjectLink: (projectId, props) => (
      <a href={`/org/acme/projects/${projectId}/settings?section=people`} {...props} />
    ),
    member: alan,
    isPending: false,
    error: null,
    data: {
      allProjects: false,
      totalProjects: 8,
      projects: [
        {
          projectId: "website",
          projectName: "Website localization",
          access: [{ kind: "owning_team", teamName: "Product", locales: [] }],
        },
        {
          projectId: "mobile",
          projectName: "Mobile app",
          access: [{ kind: "owning_team", teamName: "Product", locales: ["fr", "de"] }],
        },
        {
          projectId: "help",
          projectName: "Help center",
          access: [{ kind: "direct_grant", role: "reviewer", locales: ["es"] }],
        },
      ],
    },
  },
} satisfies Meta<typeof MemberProjectList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("3 of 8 projects")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Mobile app" })).toHaveAttribute(
      "href",
      "/org/acme/projects/mobile/settings?section=people",
    );
    await expect(canvas.getByText("Shared directly · Reviewer")).toBeInTheDocument();
  },
};

export const AllProjects: Story = {
  args: {
    member: { ...alan, role: "admin" },
    data: { allProjects: true, totalProjects: 8, projects: [] },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/sees every project in the workspace/)).toBeInTheDocument();
  },
};

export const NoProjects: Story = {
  args: { data: { allProjects: false, totalProjects: 8, projects: [] } },
};

/** The sheet around it, opened from the Members table. */
export const InSheet: Story = {
  render: (args) => <MemberProjectsSheet {...args} onOpenChange={() => {}} />,
};
