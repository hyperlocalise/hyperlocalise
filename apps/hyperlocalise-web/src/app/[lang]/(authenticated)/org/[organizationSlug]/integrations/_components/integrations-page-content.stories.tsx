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

import {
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
    await expect(await canvas.findByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(await canvas.findByRole("tab", { name: "All" })).toBeInTheDocument();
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
    await userEvent.click(await canvas.findByRole("tab", { name: "Guidelines" }));
    await expect(await canvas.findByRole("heading", { name: "Guidelines" })).toBeInTheDocument();
    await expect(await canvas.findByText("Google Drive")).toBeInTheDocument();
    await expect(await canvas.findByText("SharePoint")).toBeInTheDocument();
    await expect(await canvas.findByText("Notion")).toBeInTheDocument();
    await waitFor(async () =>
      expect(await canvas.findAllByRole("button", { name: "Coming soon" })).toHaveLength(1),
    );
    await waitFor(async () =>
      expect(await canvas.findAllByRole("button", { name: "Connect" })).toHaveLength(2),
    );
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
  play: async ({ canvas, userEvent }) => {
    await expect(await canvas.findByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    await expect(
      (await canvas.findAllByRole("button", { name: "View only" })).length,
    ).toBeGreaterThan(0);

    await userEvent.click(await canvas.findByRole("tab", { name: "Customer engagement" }));
    await expect(await canvas.findByText("Intercom")).toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Connect" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Manage" })).not.toBeInTheDocument();
    await expect(canvas.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
    await expect(canvas.queryByTestId("workos-pipes-widget")).not.toBeInTheDocument();
    await expect((await canvas.findAllByText("Admins can connect")).length).toBeGreaterThan(0);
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
    await expect(await canvas.findByRole("heading", { name: "Integrations" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Source control" }),
    ).toBeInTheDocument();
    await expect(await canvas.findByRole("heading", { name: "Collaboration" })).toBeInTheDocument();
    await expect(await canvas.findByRole("heading", { name: "Guidelines" })).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Customer engagement" }),
    ).toBeInTheDocument();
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

/** Opens the question of a connected service in its row. */
async function askToDisconnect(canvas: ReturnType<typeof within>, name: string) {
  const title: HTMLElement = await canvas.findByText(name);
  const row = title.closest<HTMLElement>("[data-testid='integration-row']")!;
  await userEvent.click(await within(row).findByRole("button", { name: "Manage" }));
  await userEvent.click(await within(row).findByRole("button", { name: "Disconnect" }));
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
