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
import { expect, fn, userEvent, waitFor } from "storybook/test";

import { Button } from "@/components/ui/button";
import {
  connectionActionsFixture,
  ExpandableStory,
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import { GitHubIntegrationRow } from "./github-integration-row";

const installation = {
  githubInstallationId: "12345678",
  accountLogin: "acme",
  accountType: "Organization",
  repositoryCount: 3,
  enabledRepositoryCount: 1,
};
const website = {
  githubRepositoryId: "101",
  fullName: "acme/website",
  private: false,
  archived: false,
  defaultBranch: "main",
  enabled: true,
  linkedProjects: [
    { id: "project-website", name: "Website" },
    { id: "project-help", name: "Help center" },
  ],
};
const repositories = [
  website,
  {
    ...website,
    githubRepositoryId: "102",
    fullName: "acme/mobile",
    private: true,
    defaultBranch: "develop",
    enabled: false,
    linkedProjects: [],
  },
  {
    ...website,
    githubRepositoryId: "103",
    fullName: "acme/old-website",
    archived: true,
    defaultBranch: null,
    enabled: false,
    linkedProjects: [],
  },
];

const meta = {
  title: "Packages/Integrations/Connecting repositories/GitHub",
  component: GitHubIntegrationRow,
  args: {
    ...connectionActionsFixture,
    installation,
    repositories,
    isLoading: false,
    loadError: null,
    isLoadingRepositories: false,
    connectResult: null,
    onConnect: fn(async () => {}),
    onRetry: fn(),
    onRefresh: fn(async () => {}),
    onEnableRepositories: fn(async () => {}),
    renderProjectLink: ({ projectId, ...link }) => <a href={`#${projectId}`} {...link} />,
    renderAutomation: (repository, enabled) =>
      enabled && !repository.archived ? (
        <Button type="button" variant="outline" size="sm">
          Automation
        </Button>
      ) : null,
  },
  render: (args) => (
    <ExpandableStory>{(state) => <GitHubIntegrationRow {...args} {...state} />}</ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof GitHubIntegrationRow>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await waitFor(() => expect(canvas.getByText("acme/website")).toBeVisible());
    await userEvent.click(canvas.getByRole("checkbox", { name: /acme\/mobile/ }));
    await userEvent.click(canvas.getByRole("button", { name: "Enable 2" }));
    await expect(args.onEnableRepositories).toHaveBeenCalledWith(["101", "102"]);
  },
};

export const Search: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.type(await canvas.findByRole("searchbox"), "mobile");
    await waitFor(() => expect(canvas.queryByText("acme/website")).not.toBeInTheDocument());
    await waitFor(() => expect(canvas.getByText("acme/mobile")).toBeVisible());
  },
};

export const RefreshFailed: Story = {
  args: {
    onRefresh: fn(async () => {
      throw new Error("GitHub did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: /Refresh/ }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("GitHub did not answer.");
  },
};

export const NotConnected: Story = {
  args: { installation: null, repositories: [] },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await expect(args.onConnect).toHaveBeenCalled();
  },
};

/** GitHub sent people back without connecting. */
export const ConnectFailed: Story = {
  args: {
    installation: null,
    repositories: [],
    connectResult: { connected: false, errorCode: "invalid_state" },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Couldn't connect GitHub");
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = {
  args: { installation: null, repositories: [], isLoading: true },
};
