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

import { ProjectAccessLanguages, ProjectAccessPathList } from "./project-access-path";

const meta = {
  title: "Packages/Projects/Sharing projects/Ways to access",
  component: ProjectAccessPathList,
  args: {
    paths: [
      { kind: "workspace_role", locales: [] },
      { kind: "owning_team", teamName: "Product", locales: ["fr", "de"] },
      { kind: "direct_grant", role: "reviewer", locales: ["fr"] },
      { kind: "team_grant", teamName: "DACH", role: "translator", locales: ["de"] },
    ],
  },
} satisfies Meta<typeof ProjectAccessPathList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** The languages someone works on, whichever way they reach the project. */
export const Languages: Story = {
  render: () => (
    <ProjectAccessLanguages
      paths={[
        { kind: "direct_grant", role: "reviewer", locales: ["fr"] },
        { kind: "team_grant", teamName: "DACH", role: "translator", locales: ["de"] },
      ]}
    />
  ),
};
