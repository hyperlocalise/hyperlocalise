"use client";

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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import {
  issuesOrganizationSlug,
  issuesSummaryFixture,
  organizationIssuesFixture,
} from "../issues/_components/issues.fixture";
import { issueSheetMswHandlers } from "../projects/[projectId]/issue-sheet/_components/issue-sheet-msw-handlers";
import { WorkspaceIssueGroupedList } from "./workspace-issue-grouped-list";

const meta = {
  title: "App/Queries/Grouped List",
  component: WorkspaceIssueGroupedList,
  parameters: { layout: "padded" },
  args: {
    organizationSlug: issuesOrganizationSlug,
    issues: organizationIssuesFixture,
    summary: issuesSummaryFixture,
    showProject: true,
    isLoading: false,
    isError: false,
    empty: "No issues",
    error: "Failed to load",
    onIssueActivate: fn(),
  },
} satisfies Meta<typeof WorkspaceIssueGroupedList>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The reason stands in the row it is about. */
export const AssigneeNotSaved: Story = {
  parameters: {
    msw: {
      handlers: [
        http.patch("*/v1/orgs/:organizationSlug/projects/:projectId/issue-sheet/:issueId", () =>
          HttpResponse.json(
            { error: "internal", message: "The server is busy. Try again in a minute." },
            { status: 500 },
          ),
        ),
        ...issueSheetMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    const [assignee] = await canvas.findAllByRole("button", { name: /assignee/i });
    await waitFor(() => expect(assignee!).toBeEnabled());
    await userEvent.click(assignee!);
    const options = await screen.findAllByRole("option");
    await userEvent.click(options.at(-1)!);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't save changes");
  },
};
