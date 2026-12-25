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
import { fn } from "storybook/test";

import { QaProjectsTable } from "./qa-projects-table";
import { qaWorkspaceReports } from "./qa-reports.fixture";
import { summarizeWorkspaceQa } from "./qa-workspace-summary";

const meta = {
  title: "Packages/QA/Following scans/QA Projects Table",
  component: QaProjectsTable,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    projects: summarizeWorkspaceQa(qaWorkspaceReports).projects,
    reports: qaWorkspaceReports,
    onShowFindings: fn(),
    renderProjectLink: (projectId) => <a href={`#${projectId}`} />,
    renderSettingsLink: (projectId) => <a href={`#${projectId}-settings`} />,
  },
} satisfies Meta<typeof QaProjectsTable>;

export default meta;
type Story = StoryObj<typeof meta>;

/** A project that was checked, one being checked, one never checked, and one that failed. */
export const Default: Story = {};
