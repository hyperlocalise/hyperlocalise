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
import { expect, screen, userEvent, waitFor, within } from "storybook/test";

import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { DISABLED_WORKSPACE_FEATURE_FLAGS } from "@/lib/flags/workos-flag-entities";
import { SUPPORT_EMAIL } from "@/lib/support-contact";

import {
  createIntegrationsSavedTmsMswHandlers,
  integrationsConnectedMswHandlers,
  integrationsDisconnectedMswHandlers,
  integrationsExpiredMswHandlers,
  integrationsLoadingMswHandlers,
} from "./integrations-msw-handlers";
import { integrationsOrganizationSlug } from "./integrations.fixture";
import { IntegrationsPageContent } from "./integrations-page-content";

const meta = {
  title: "App/Integrations/Page",
  component: IntegrationsPageContent,
  decorators: [
    (Story, context) => (
      <AppShellStoreProvider
        defaultNavigationGroups={[]}
        workspaceFeatureFlags={{
          ...DISABLED_WORKSPACE_FEATURE_FLAGS,
          externalTms: context.parameters.externalTms !== false,
        }}
      >
        <Story />
      </AppShellStoreProvider>
    ),
  ],
  parameters: {
    layout: "fullscreen",
    nextjs: {
      appDirectory: true,
      navigation: {
        pathname: `/org/${integrationsOrganizationSlug}/integrations`,
        query: {},
      },
    },
  },
  args: {
    organizationSlug: integrationsOrganizationSlug,
    membershipRole: "admin",
    canSeeConnections: true,
    errorCode: null,
  },
} satisfies Meta<typeof IntegrationsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    const inUse = within(await canvas.findByRole("region", { name: "In use" }));
    await expect((await inUse.findAllByRole("group"))[0]).toHaveAccessibleName("Contentful");
    await expect(
      await canvas.findByRole("heading", { name: "Source control" }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Translation Management System" }),
    ).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Content & publishing" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("heading", { name: "Guidelines" })).toBeInTheDocument();
    await expect(await canvas.findByText("Google Drive")).toBeInTheDocument();
    await expect(await canvas.findByText("SharePoint")).toBeInTheDocument();
    await expect(await canvas.findByText("Notion")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Experimentation" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Projects & files")).toBeInTheDocument();
    await expect(await canvas.findByText("Pages")).toBeInTheDocument();
    await expect(await canvas.findByText("Hyperlab")).toBeInTheDocument();
    await expect(await canvas.findByText("Statsig")).toBeInTheDocument();
    await expect(await canvas.findByText("HyperSEO")).toBeInTheDocument();
    await expect((await canvas.findAllByText("Included")).length).toBeGreaterThan(0);
    await expect(await canvas.findByRole("heading", { name: "Collaboration" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Customer engagement" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByText("Zernio")).toBeInTheDocument();
    await expect(canvas.queryByText("Model provider")).not.toBeInTheDocument();
    await expect(await canvas.findByText("GitHub")).toBeInTheDocument();
    await expect(await canvas.findByText("Crowdin")).toBeInTheDocument();
    await expect(await canvas.findByText("Contentful")).toBeInTheDocument();
    await expect(await canvas.findByText("Canva")).toBeInTheDocument();
    await expect(await canvas.findByText("Webflow")).toBeInTheDocument();
    await expect(await canvas.findByText("Sanity")).toBeInTheDocument();
    await expect(await canvas.findByText("Intercom")).toBeInTheDocument();
    await expect(await canvas.findByText("Zernio")).toBeInTheDocument();
    await expect(await canvas.findByText("Semrush")).toBeInTheDocument();
    await expect(await canvas.findByText("Ahrefs")).toBeInTheDocument();
    await expect(await canvas.findByText("Google Search Console")).toBeInTheDocument();
    await expect(await canvas.findByText("Similarweb")).toBeInTheDocument();
    await expect(await canvas.findByText("Slack")).toBeInTheDocument();
    await expect(await canvas.findByText("Email")).toBeInTheDocument();
    await expect(await canvas.findByText("Atlassian")).toBeInTheDocument();
    await expect(await canvas.findByText("Jira")).toBeInTheDocument();
    await expect(await canvas.findByText("Braze")).toBeInTheDocument();
    await expect(await canvas.findByText("Iterable")).toBeInTheDocument();
    await expect(await canvas.findByText("Customer.io")).toBeInTheDocument();
    await expect(await canvas.findByText("HubSpot")).toBeInTheDocument();
    await expect(await canvas.findByText("Mailchimp")).toBeInTheDocument();
    await expect(await canvas.findByText("Loops")).toBeInTheDocument();
    await expect(await canvas.findByText("SendGrid")).toBeInTheDocument();
    await expect(await canvas.findByText("Resend")).toBeInTheDocument();
    await expect(canvas.queryByText("Open AI")).not.toBeInTheDocument();
  },
};

/** Without a TMS turned on for the workspace, its rows say Ask us instead of Connect. */
export const TmsOff: Story = {
  parameters: { externalTms: false, msw: { handlers: integrationsConnectedMswHandlers } },
  play: async ({ canvas, userEvent }) => {
    const crowdin = within(await canvas.findByRole("group", { name: "Crowdin" }));
    const link = await crowdin.findByRole("link", { name: "Ask us to connect Crowdin" });
    await expect(link).toHaveTextContent("Ask us");
    await expect(link.getAttribute("href")).toContain(`mailto:${SUPPORT_EMAIL}?`);
    await expect(link.getAttribute("href")).toContain("Crowdin");
    await expect(link.getAttribute("href")).toContain(integrationsOrganizationSlug);
    await expect(crowdin.queryByRole("button")).not.toBeInTheDocument();
    await expect(canvas.getAllByRole("link", { name: /^Ask us to connect/ })).toHaveLength(4);

    const field = canvas.getByRole("searchbox", { name: "Search integrations" });
    await userEvent.type(field, "crowd");
    await waitFor(() => expect(canvas.queryByText("Semrush")).not.toBeInTheDocument());
    await expect(canvas.getByRole("group", { name: "Crowdin" })).toBeInTheDocument();
    await userEvent.clear(field);
  },
};

/** A TMS that was connected before still takes one of the plan's integrations, until it's disconnected. */
export const TmsOffStillConnected: Story = {
  parameters: { externalTms: false, msw: { handlers: createIntegrationsSavedTmsMswHandlers() } },
  play: async ({ canvas, userEvent }) => {
    const inUse = within(await canvas.findByRole("region", { name: "In use" }));
    const crowdin = within(await inUse.findByRole("group", { name: "Crowdin" }));
    await expect(crowdin.getByRole("link", { name: /^Ask us/ })).toBeInTheDocument();
    await userEvent.click(crowdin.getByRole("button", { name: "Disconnect Crowdin" }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Disconnect Crowdin" }));
    await waitFor(() =>
      expect(inUse.queryByRole("group", { name: "Crowdin" })).not.toBeInTheDocument(),
    );
    const row = within(canvas.getByRole("group", { name: "Crowdin" }));
    await expect(row.getByRole("link", { name: /^Ask us/ })).toBeInTheDocument();
    await expect(row.queryByRole("button")).not.toBeInTheDocument();
  },
};

/** Where a saved link to something in a TMS leads while it is off. */
export const TmsOffFromLink: Story = {
  args: { fromTmsLink: true },
  parameters: { externalTms: false, msw: { handlers: integrationsConnectedMswHandlers } },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByText(/Connecting one is not turned on for this workspace/),
    ).toBeInTheDocument();
  },
};

/** Only people who can connect a service can ask us. */
export const TmsOffMember: Story = {
  args: { membershipRole: "member" },
  parameters: { externalTms: false, msw: { handlers: integrationsConnectedMswHandlers } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("region", { name: "In use" })).toBeInTheDocument();
    const crowdin = within(canvas.getByRole("group", { name: "Crowdin" }));
    await expect(crowdin.getByText("Admins can ask us")).toBeInTheDocument();
    await expect(crowdin.queryByRole("link")).not.toBeInTheDocument();
  },
};

async function search(canvas: ReturnType<typeof within>, text: string) {
  await userEvent.type(await canvas.findByRole("searchbox", { name: "Search integrations" }), text);
}

/** The name of a category finds its products, also those that are in use. */
export const SearchCategory: Story = {
  parameters: Default.parameters,
  play: async ({ canvas }) => {
    await search(canvas, "customer engagement");
    await waitFor(() => expect(canvas.queryByText("Semrush")).not.toBeInTheDocument());
    await expect(canvas.getByRole("heading", { name: "Customer engagement" })).toBeInTheDocument();
    await expect(canvas.getByText("Zernio")).toBeInTheDocument();
    await expect(canvas.getByText("Intercom")).toBeInTheDocument();
  },
};

export const SearchComingSoon: Story = {
  parameters: Default.parameters,
  play: async ({ canvas }) => {
    await search(canvas, "experimentation");
    await waitFor(() => expect(canvas.queryByText("Semrush")).not.toBeInTheDocument());
    await expect(canvas.getByRole("link", { name: "Open" })).toBeInTheDocument();
    const soon = within(canvas.getByRole("region", { name: "Coming soon" }));
    await expect(soon.getByText("Statsig")).toBeInTheDocument();
    await expect(soon.queryByRole("button")).not.toBeInTheDocument();
  },
};

export const Disconnected: Story = {
  parameters: {
    msw: {
      handlers: integrationsDisconnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.queryByText("Hyperlocalise GO")).not.toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("button", { name: "Connect" })).length,
    ).toBeGreaterThan(0);
  },
};

/** What stopped working says so on its row, and offers Reconnect instead of Connect. */
export const SignInExpired: Story = {
  parameters: { msw: { handlers: integrationsExpiredMswHandlers } },
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Sign-in expired")).toBeInTheDocument();
    await expect(await canvas.findByText("Key refused")).toBeInTheDocument();
    await expect(await canvas.findByText("2 syncs stopped")).toBeInTheDocument();
    await expect(await canvas.findAllByRole("button", { name: "Reconnect" })).toHaveLength(2);
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: integrationsLoadingMswHandlers,
    },
  },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvasElement.querySelectorAll('[data-slot="skeleton"]').length).toBeGreaterThan(
      0,
    );
  },
};

export const ReadOnly: Story = {
  args: {
    membershipRole: "developer",
  },
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("button", { name: "View only" })).length,
    ).toBeGreaterThan(0);

    await search(canvas, "customer engagement");
    await expect(await canvas.findByText("Intercom")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
    await expect(canvas.queryByTestId("workos-pipes-widget")).not.toBeInTheDocument();
    await expect((await canvas.findAllByText("Admins can connect")).length).toBeGreaterThan(0);
  },
};

/** Reviewers may not see the workspace's connections. They connect their own Linear and Jira. */
export const Reviewer: Story = {
  args: {
    canSeeConnections: false,
    membershipRole: "reviewer",
  },
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    const linear = within(await canvas.findByRole("group", { name: "Linear" }));
    await expect(await linear.findByRole("button", { name: "Connect" })).toBeInTheDocument();
    const jira = within(canvas.getByRole("group", { name: "Jira" }));
    await expect(await jira.findByRole("button", { name: "Connect" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Collaboration" })).toBeInTheDocument();
    await expect(await canvas.findByText(/what the workspace has connected/)).toBeInTheDocument();
    await expect(canvas.queryByText(/Nothing is connected yet/)).not.toBeInTheDocument();
    for (const name of ["Slack", "Email", "GitHub", "GitLab", "Google Drive", "Zernio"]) {
      await expect(canvas.queryByText(name)).not.toBeInTheDocument();
    }
    for (const name of ["Source control", "Guidelines", "Customer engagement"]) {
      await expect(canvas.queryByRole("heading", { name })).not.toBeInTheDocument();
    }
  },
};

export const OAuthError: Story = {
  args: {
    errorCode: "crowdin_user_oauth_invalid",
  },
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("alert")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin account link failed")).toBeInTheDocument();
  },
};

/** Opens the question in the settings of a connected service. */
async function askToDisconnect(canvas: ReturnType<typeof within>, name: string) {
  // The row moves under In use once everything is loaded.
  const inUse = within(await canvas.findByRole("region", { name: "In use" }));
  const row = within(await inUse.findByRole("group", { name }));
  await userEvent.click(row.getByRole("button", { name: "Manage" }));
  const settings = within(await screen.findByRole("dialog", { name }));
  await userEvent.click(await settings.findByRole("button", { name: "Disconnect" }));
  return within(await screen.findByRole("alertdialog", { name: `Disconnect ${name}?` }));
}

export const DisconnectCrowdin: Story = {
  parameters: Default.parameters,
  play: async ({ canvas }) => {
    const dialog = await askToDisconnect(canvas, "Crowdin");
    await expect(dialog.getByRole("button", { name: "Disconnect Crowdin" })).toBeEnabled();
  },
};

export const DisconnectContentful: Story = {
  parameters: Default.parameters,
  play: async ({ canvas }) => {
    const dialog = await askToDisconnect(canvas, "Contentful");
    await expect(dialog.getByRole("button", { name: "Disconnect Contentful" })).toBeEnabled();
  },
};
