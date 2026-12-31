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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { autumnMswHandlers } from "@/components/billing/autumn-msw-handlers";

import {
  APP_SHELL_STORY_ORGANIZATION_SLUG,
  APP_SHELL_STORY_PROJECT_ID,
  AppShellHeaderActionDemo,
  AppShellStoryFrame,
  appShellStoryTmsConnectCta,
  appShellStoryUser,
} from "./app-shell.stories.fixture";

const meta = {
  title: "App Shell/Shell",
  parameters: {
    layout: "fullscreen",
    msw: { handlers: autumnMswHandlers() },
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/dashboard`,
      },
    },
  },
  render: () => <AppShellStoryFrame />,
} satisfies Meta;

export default meta;
type Story = StoryObj<typeof meta>;

export const WorkspaceDashboard: Story = {
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: /Account/i })).toBeInTheDocument();
    await expect(await canvas.findByRole("button", { name: /^Help/ })).toBeInTheDocument();
    await expect(
      // The breadcrumb and the sidebar.
      await canvas.findAllByRole("link", { name: "Overview", current: "page" }),
    ).toHaveLength(2);
  },
};

export const ProjectSettings: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/settings`,
      },
    },
  },
  render: () => (
    <AppShellStoryFrame>
      <AppShellHeaderActionDemo />
    </AppShellStoryFrame>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: "Save changes" })).toBeInTheDocument();
    await expect(
      // The breadcrumb and the project panel.
      await canvas.findAllByRole("link", { name: "Settings", current: "page" }),
    ).toHaveLength(2);
  },
};

export const TmsConnectPrompt: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/dashboard`,
      },
    },
  },
  render: () => <AppShellStoryFrame tmsUserConnectCta={appShellStoryTmsConnectCta} />,
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: /Connect Crowdin/i })).toBeInTheDocument();
  },
};

export const ContentEditorFooter: Story = {
  parameters: {
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${APP_SHELL_STORY_ORGANIZATION_SLUG}/projects/${APP_SHELL_STORY_PROJECT_ID}/strings`,
      },
    },
  },
  render: () => (
    <AppShellStoryFrame autumnConfigured showBillingLink>
      <p className="text-sm text-muted-foreground">
        In the content editor the start of the footer is about the open file.
      </p>
    </AppShellStoryFrame>
  ),
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("button", { name: /^Help/ })).toBeInTheDocument();
  },
};

export const AiCreditQuickView: Story = {
  play: async ({ canvas, canvasElement }) => {
    const trigger = await canvas.findByRole("button", {
      name: /^AI credit.*\$42\.10 \/ \$100\.00/,
    });
    await userEvent.click(trigger);
    const body = within(canvasElement.ownerDocument.body);
    await expect(await body.findByText("$42.10 of $100.00 used")).toBeInTheDocument();
    await expect(body.getByRole("link", { name: "Open billing" })).toBeInTheDocument();
  },
};

export const AiCreditNearLimit: Story = {
  parameters: { msw: { handlers: autumnMswHandlers("nearLimit") } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("$96.40 / $100.00")).toBeInTheDocument();
  },
};

export const AiCreditUsedUp: Story = {
  parameters: { msw: { handlers: autumnMswHandlers("usedUp") } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("$100.00 / $100.00")).toBeInTheDocument();
  },
};

/** On a contract that allows it, usage goes past the credit, and the footer says by how much. */
export const AiCreditOverage: Story = {
  parameters: { msw: { handlers: autumnMswHandlers("overage") } },
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByText("$114.25 / $100.00"));
    const overage = await screen.findByText("$14.25 over your credit");
    await waitFor(() => expect(overage).toBeVisible());
    await expect(screen.queryByText(/remaining/)).toBeNull();
  },
};

export const AiCreditUnlimited: Story = {
  parameters: { msw: { handlers: autumnMswHandlers("unlimited") } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Unlimited")).toBeInTheDocument();
  },
};

export const LimitedAdminMenu: Story = {
  render: () => (
    <AppShellStoryFrame showApiKeysLink={false} showBillingLink={false} showMembersLink={false} />
  ),
  play: async ({ canvas, userEvent: storyUserEvent }) => {
    await storyUserEvent.click(canvas.getByRole("button", { name: /Account/i }));

    const menu = within(document.body);
    await expect(menu.getByRole("menuitem", { name: "Account" })).toBeInTheDocument();
    await expect(menu.queryByRole("menuitem", { name: "Members" })).not.toBeInTheDocument();
    await expect(menu.queryByRole("menuitem", { name: "Billing" })).not.toBeInTheDocument();
  },
};

export const AccountMenuOpen: Story = {
  play: async ({ canvas }) => {
    const accountButton = await canvas.findByRole("button", { name: /Account/i });
    await userEvent.click(accountButton);

    const menu = within(document.body);
    await expect(await menu.findByText(appShellStoryUser.name)).toBeInTheDocument();
    await expect(await menu.findByText(appShellStoryUser.email)).toBeInTheDocument();
    await expect(await menu.findByRole("menuitemradio", { name: "Light" })).toBeInTheDocument();
    await expect(await menu.findByRole("menuitemradio", { name: "Dark" })).toBeInTheDocument();
    await expect(await menu.findByRole("menuitemradio", { name: "System" })).toBeInTheDocument();
  },
};

const commandMenuHandlers = [
  http.get("*/v1/orgs/:organizationSlug/issue-sheet/search", () =>
    HttpResponse.json({
      issues: [
        {
          issueId: "issue_1",
          projectId: APP_SHELL_STORY_PROJECT_ID,
          title: "Is the checkout tone formal?",
          status: "open",
        },
      ],
    }),
  ),
  http.get("*/v1/orgs/:organizationSlug/projects", () =>
    HttpResponse.json({ projects: [{ id: APP_SHELL_STORY_PROJECT_ID, name: "Checkout website" }] }),
  ),
  http.get("*/v1/orgs/:organizationSlug/jobs", () => HttpResponse.json({ jobs: [] })),
  http.get("*/v1/orgs/:organizationSlug/glossaries", () =>
    HttpResponse.json({ glossaries: [{ id: "glossary_1", name: "Checkout terms" }], total: 1 }),
  ),
  http.get("*/v1/orgs/:organizationSlug/translation-memories", ({ request }) => {
    const search = new URL(request.url).searchParams.get("search")?.toLowerCase() ?? "";
    const memories = [
      { id: "memory_1", name: "Checkout and payments" },
      { id: "memory_2", name: "Legal" },
    ].filter(({ name }) => name.toLowerCase().includes(search));
    return HttpResponse.json({ memories, total: memories.length });
  }),
  http.get("*/v1/orgs/:organizationSlug/dictionaries", () =>
    HttpResponse.json({ dictionaries: [], total: 0 }),
  ),
  http.get("*/api/orgs/:organizationSlug/automations", () =>
    HttpResponse.json({ automations: [] }),
  ),
  http.get("*/api/orgs/:organizationSlug/visual-workflows", () =>
    HttpResponse.json({ visualWorkflows: [] }),
  ),
  http.get("*/api/orgs/:organizationSlug/tms-provider/connection", () =>
    HttpResponse.json({ connection: null }),
  ),
];

export const CommandMenuFindsContent: Story = {
  parameters: { msw: { handlers: [...commandMenuHandlers, ...autumnMswHandlers()] } },
  beforeEach: () => localStorage.clear(),
  play: async () => {
    await userEvent.keyboard("{Control>}k{/Control}");
    await userEvent.type(await screen.findByRole("combobox"), "checkout");
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Checkout and payments" })).toBeVisible(),
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: "Checkout terms" })).toBeVisible(),
    );
    await waitFor(() =>
      expect(screen.getByRole("option", { name: /checkout tone/ })).toBeVisible(),
    );
    await expect(screen.queryByRole("option", { name: "Legal" })).not.toBeInTheDocument();
  },
};
