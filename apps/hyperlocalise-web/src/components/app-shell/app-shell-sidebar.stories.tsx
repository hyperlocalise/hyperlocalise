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
import { expect, userEvent, within, waitFor } from "storybook/test";

import { encodeProviderProjectId } from "@/lib/providers/jobs/tms-provider-resource-id";

import {
  APP_SHELL_STORY_LINKED_DOMAIN_ID,
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  APP_SHELL_STORY_PROJECT_ID,
  AppShellSidebarStoryFrame,
} from "./app-shell.stories.fixture";

const connectedTmsProjectId = encodeProviderProjectId({
  providerKind: "crowdin",
  externalProjectId: "project_website",
});

const meta = {
  title: "App Shell/Sidebar",
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/dashboard`,
      },
    },
  },
  render: () => <AppShellSidebarStoryFrame />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const GlobalNavigation: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("link", { name: "New Request" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Overview" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Inbox" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Projects" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Automations" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Settings" })).toBeInTheDocument();
  },
};

export const InboxActive: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/inbox`,
      },
    },
  },
  play: async ({ canvas }) => {
    const inboxLink = await canvas.findByRole("link", { name: "Inbox" });
    await expect(inboxLink).toHaveAttribute("aria-current", "page");
  },
};

export const NewRequestActive: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/inbox/new`,
      },
    },
  },
  play: async ({ canvas }) => {
    const newRequestLink = await canvas.findByRole("link", { name: "New Request" });
    await expect(newRequestLink).toHaveAttribute("aria-current", "page");
    const inboxLink = await canvas.findByRole("link", { name: "Inbox" });
    await expect(inboxLink).not.toHaveAttribute("aria-current");
  },
};

export const ProjectNavigation: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/files`,
      },
    },
  },
  render: () => <AppShellSidebarStoryFrame variant="project" />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Website localization")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "All projects" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Files" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Overview" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Branches" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: /Video Editor/ })).not.toBeInTheDocument();
  },
};

export const ProjectNavigationConnectedTms: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${encodeURIComponent(connectedTmsProjectId)}/files`,
      },
    },
  },
  render: () => (
    <AppShellSidebarStoryFrame
      variant="project"
      projectId={connectedTmsProjectId}
      projectName="Crowdin website"
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Crowdin website")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Files" })).toBeInTheDocument();
    await expect(canvas.queryByRole("link", { name: "Branches" })).not.toBeInTheDocument();
  },
};

export const DomainNavigation: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/domains/${APP_SHELL_STORY_LINKED_DOMAIN_ID}/keywords`,
      },
    },
  },
  render: () => <AppShellSidebarStoryFrame variant="domain" />,
  play: async ({ canvas }) => {
    await expect(canvas.getByText("hyperlocalise.com")).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "All domains" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Keyword research" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Overview" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Prompt explorer" })).toBeInTheDocument();
  },
};

export const HyperlabNavigation: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/hyperlab/experiments`,
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("link", { name: "Workspace" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Home" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Experiments" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Audiences" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "Flags" })).toBeInTheDocument();
    await expect(await canvas.findByRole("link", { name: "API keys" })).toBeInTheDocument();
    const experimentsLink = await canvas.findByRole("link", { name: "Experiments" });
    await expect(experimentsLink).toHaveAttribute("aria-current", "page");
  },
};

export const Collapsed: Story = {
  render: () => <AppShellSidebarStoryFrame collapsed />,
  play: async () => {
    const sidebar = document.querySelector('[data-slot="sidebar"]');
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");
    await expect(sidebar).toHaveAttribute("data-collapsible", "icon");
  },
};

export const SwitchWorkspace: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^Current workspace/ }));
    const menu = within(document.body);
    await expect(
      await menu.findByRole("menuitem", { name: /Acme Localization/ }),
    ).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: /Beta Workspace/ })).toBeInTheDocument();
    await expect(menu.getByRole("menuitem", { name: "View all workspaces" })).toBeInTheDocument();
  },
};

export const ToggleCollapse: Story = {
  play: async ({ canvas }) => {
    // The thin rail along the edge has the same name, but it isn't a tab stop.
    const trigger = await within(await canvas.findByRole("main")).findByRole("button", {
      name: "Collapse Sidebar",
    });
    await userEvent.click(trigger);

    const sidebar = document.querySelector('[data-slot="sidebar"]');
    await expect(sidebar).toHaveAttribute("data-state", "collapsed");

    await userEvent.click(
      within(canvas.getByRole("main")).getByRole("button", { name: "Expand Sidebar" }),
    );
    await expect(sidebar).toHaveAttribute("data-state", "expanded");
    for (const name of ["Workspace", "Content Intelligence"]) {
      await waitFor(async () => expect(await canvas.findByText(name)).toBeVisible());
      await expect(canvas.queryByRole("button", { name })).toBeNull();
    }
    await waitFor(async () =>
      expect(await canvas.findByRole("link", { name: "Inbox" })).toBeVisible(),
    );
    await waitFor(async () =>
      expect(await canvas.findByRole("link", { name: "Glossaries" })).toBeVisible(),
    );
  },
};
