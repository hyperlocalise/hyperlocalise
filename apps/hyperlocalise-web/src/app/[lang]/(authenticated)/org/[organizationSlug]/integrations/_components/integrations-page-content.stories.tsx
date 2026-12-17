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
import { AppShellStoreProvider } from "@/components/app-shell/store/app-shell-store-context";
import { DISABLED_WORKSPACE_FEATURE_FLAGS } from "@/lib/flags/workos-flag-entities";
import { SUPPORT_EMAIL } from "@/lib/support-contact";

import {
  integrationsConnectedMswHandlers,
  integrationsDisconnectedMswHandlers,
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
    canManageProviderIntegrations: true,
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
    await expect(canvas.getByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.getByRole("tab", { name: "All" })).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "Source control" })).toBeInTheDocument();
    await expect(canvas.getByText("Translation Management System")).toBeInTheDocument();
    await expect(canvas.getByText("Content & publishing")).toBeInTheDocument();
    await expect(canvas.getByText("Guidelines")).toBeInTheDocument();
    await expect(canvas.getByText("Google Drive")).toBeInTheDocument();
    await expect(canvas.getByText("SharePoint")).toBeInTheDocument();
    await expect(canvas.getByText("Notion")).toBeInTheDocument();
    await expect(canvas.getByText("Experimentation")).toBeInTheDocument();
    await expect(canvas.getByText("Projects & files")).toBeInTheDocument();
    await expect(canvas.getByText("Pages")).toBeInTheDocument();
    await expect(canvas.getByText("Hyperlab")).toBeInTheDocument();
    await expect(canvas.getByText("Statsig")).toBeInTheDocument();
    await expect(canvas.getByText("HyperSEO")).toBeInTheDocument();
    await expect(canvas.getAllByText("Included").length).toBeGreaterThan(0);
    await expect(canvas.getByText("Collaboration")).toBeInTheDocument();
    await expect(canvas.getByText("Customer engagement")).toBeInTheDocument();
    await expect(canvas.getByText("Zernio")).toBeInTheDocument();
    await expect(canvas.queryByText("Model provider")).not.toBeInTheDocument();
    await expect(canvas.getByText("GitHub")).toBeInTheDocument();
    await expect(canvas.getByText("Crowdin")).toBeInTheDocument();
    await expect(canvas.getByText("Contentful")).toBeInTheDocument();
    await expect(canvas.getByText("Canva")).toBeInTheDocument();
    await expect(canvas.getByText("Webflow")).toBeInTheDocument();
    await expect(canvas.getByText("Sanity")).toBeInTheDocument();
    await expect(canvas.getByText("Intercom")).toBeInTheDocument();
    await expect(canvas.getByText("Zernio")).toBeInTheDocument();
    await expect(canvas.getByText("Semrush")).toBeInTheDocument();
    await expect(canvas.getByText("Ahrefs")).toBeInTheDocument();
    await expect(canvas.getByText("Google Search Console")).toBeInTheDocument();
    await expect(canvas.getByText("Similarweb")).toBeInTheDocument();
    await expect(canvas.getByText("Slack")).toBeInTheDocument();
    await expect(canvas.getByText("Email")).toBeInTheDocument();
    await expect(canvas.getByText("Atlassian")).toBeInTheDocument();
    await expect(canvas.getByText("Jira")).toBeInTheDocument();
    await expect(canvas.getByText("Braze")).toBeInTheDocument();
    await expect(canvas.getByText("Iterable")).toBeInTheDocument();
    await expect(canvas.getByText("Customer.io")).toBeInTheDocument();
    await expect(canvas.getByText("HubSpot")).toBeInTheDocument();
    await expect(canvas.getByText("Mailchimp")).toBeInTheDocument();
    await expect(canvas.getByText("Loops")).toBeInTheDocument();
    await expect(canvas.getByText("SendGrid")).toBeInTheDocument();
    await expect(canvas.getByText("Resend")).toBeInTheDocument();
    await expect(canvas.queryByText("Open AI")).not.toBeInTheDocument();
  },
};

export const RequestTmsSupport: Story = {
  parameters: { externalTms: false, msw: { handlers: integrationsConnectedMswHandlers } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Translation Management System" }));
    const link = canvas.getByRole("link", { name: "Request TMS support" });
    await expect(link.getAttribute("href")).toContain(`mailto:${SUPPORT_EMAIL}?`);
    await expect(link.getAttribute("href")).toContain(integrationsOrganizationSlug);
    await expect(canvas.getByRole("link", { name: "View projects" })).toBeInTheDocument();
    const buttons = canvas.getAllByRole("button", { name: "Connect" });
    for (const button of buttons) await expect(button).toBeDisabled();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
  },
};

export const FilteredCategory: Story = {
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "MCP servers" }));
    await expect(canvas.getByRole("heading", { name: "MCP servers" })).toBeInTheDocument();
    await expect(canvas.getByText("MCP Server")).toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { name: "Source control" })).not.toBeInTheDocument();
  },
};

export const CustomerEngagement: Story = {
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Customer engagement" }));
    await expect(canvas.getByRole("heading", { name: "Customer engagement" })).toBeInTheDocument();
    await expect(canvas.getByText("Zernio")).toBeInTheDocument();
    await expect(canvas.getByText("Intercom")).toBeInTheDocument();
    await expect(canvas.queryByText("Semrush")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Ahrefs")).not.toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { name: "SEO tools" })).not.toBeInTheDocument();
  },
};

export const ExperimentationComingSoon: Story = {
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Experimentation" }));
    await expect(canvas.getByRole("heading", { name: "Experimentation" })).toBeInTheDocument();
    await expect(canvas.getByText("Hyperlab")).toBeInTheDocument();
    await expect(canvas.getByText("Statsig")).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Coming soon" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Open" })).toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { name: "SEO tools" })).not.toBeInTheDocument();
  },
};

export const GuidelinesComingSoon: Story = {
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Guidelines" }));
    await expect(canvas.getByRole("heading", { name: "Guidelines" })).toBeInTheDocument();
    await expect(canvas.getByText("Google Drive")).toBeInTheDocument();
    await expect(canvas.getByText("SharePoint")).toBeInTheDocument();
    await expect(canvas.getByText("Notion")).toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Coming soon" })).toHaveLength(2);
    await expect(canvas.getByRole("button", { name: "Connect" })).toBeInTheDocument();
    await expect(canvas.queryByRole("heading", { name: "Source control" })).not.toBeInTheDocument();
    await expect(canvas.queryByText("Contentful")).not.toBeInTheDocument();
  },
};

export const Disconnected: Story = {
  parameters: {
    msw: {
      handlers: integrationsDisconnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.queryByText("Hyperlocalise GO")).not.toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "Connect" }).length).toBeGreaterThan(0);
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
  play: async ({ canvas, userEvent }) => {
    await expect(canvas.getByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    await expect(canvas.getAllByRole("button", { name: "View only" }).length).toBeGreaterThan(0);

    await userEvent.click(canvas.getByRole("tab", { name: "Customer engagement" }));
    await expect(canvas.getByText("Intercom")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
    await expect(canvas.queryByTestId("workos-pipes-widget")).not.toBeInTheDocument();
    await expect(canvas.getAllByText("Admins can connect").length).toBeGreaterThan(0);
  },
};

export const WithoutProviderIntegrations: Story = {
  args: {
    canManageProviderIntegrations: false,
    membershipRole: "developer",
  },
  parameters: {
    msw: {
      handlers: integrationsConnectedMswHandlers,
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.getByText("Source control")).toBeInTheDocument();
    await expect(canvas.getByText("Collaboration")).toBeInTheDocument();
    await expect(canvas.getByText("Guidelines")).toBeInTheDocument();
    await expect(canvas.getByText("Customer engagement")).toBeInTheDocument();
    await expect(canvas.queryByText("Zernio")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Translation Management System")).not.toBeInTheDocument();
    await expect(canvas.queryByText("Model provider")).not.toBeInTheDocument();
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
