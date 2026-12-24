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
import { expect, screen, userEvent, within } from "storybook/test";

import { GitLabServerConnectionPanel } from "./gitlab-server-connection-panel";
import { integrationsOrganizationSlug } from "./integrations.fixture";

const CONNECTIONS_URL = "*/api/orgs/:organizationSlug/gitlab/connections";

const website = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Website repositories",
  storedName: "Website repositories",
  isDefault: true,
  serverUrl: "https://git.example.com",
  connectedUsername: "translations-bot",
  maskedTokenSuffix: "••••abcd",
  updatedAt: "2026-11-03T00:00:00.000Z",
  syncCount: 2,
};

const app = {
  ...website,
  id: "22222222-2222-4222-8222-222222222222",
  name: "Mobile app",
  storedName: "Mobile app",
  isDefault: false,
  serverUrl: "https://gitlab.com",
  syncCount: 0,
};

const meta = {
  title: "App/Integrations/GitLab",
  component: GitLabServerConnectionPanel,
  args: { organizationSlug: integrationsOrganizationSlug, disabled: false, isLast: true },
  parameters: {
    layout: "padded",
    msw: {
      handlers: [
        http.get(CONNECTIONS_URL, () => HttpResponse.json({ gitlabConnections: [website, app] })),
        http.get(`${CONNECTIONS_URL}/:connectionId/check`, () =>
          HttpResponse.json({ working: true, abilities: null, readsProjects: true }),
        ),
        http.delete(`${CONNECTIONS_URL}/:connectionId`, () => HttpResponse.error()),
      ],
    },
  },
} satisfies Meta<typeof GitLabServerConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

async function askToDisconnect(canvas: ReturnType<typeof within>) {
  await userEvent.click(await canvas.findByRole("button", { name: "Manage" }));
  await userEvent.click(
    await canvas.findByRole("button", { name: "Disconnect Website repositories" }),
  );
  return within(
    await screen.findByRole("alertdialog", { name: "Disconnect Website repositories?" }),
  );
}

/** The question says which connection takes over, because this one is the default. */
export const Disconnect: Story = {
  play: async ({ canvas }) => {
    const question = await askToDisconnect(canvas);
    await expect(question.getByText(/will use Mobile app instead/)).toBeInTheDocument();
  },
};

export const DisconnectFailed: Story = {
  play: async ({ canvas }) => {
    const question = await askToDisconnect(canvas);
    await userEvent.click(question.getByRole("button", { name: "Disconnect GitLab" }));
    await expect(await question.findByRole("alert")).toHaveTextContent(
      "Couldn't disconnect Website repositories",
    );
    await expect(
      question.getByText("Check your internet connection and try again."),
    ).toBeInTheDocument();
  },
};
