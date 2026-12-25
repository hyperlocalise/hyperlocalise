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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import {
  connectionActionsFixture,
  ExpandableStory,
} from "@/packages/integrations/browsing-integrations/connections.fixture";

import { GitLabConnectionStatus } from "./gitlab-connection-status";
import { GitLabEgressAddresses } from "./gitlab-egress-addresses";
import { GitLabServerConnectionPanel } from "./gitlab-server-connection-panel";

const website = {
  id: "gitlab-website",
  name: "Website repositories",
  storedName: "Website repositories",
  isDefault: true,
  serverUrl: "https://git.example.com",
  connectedUsername: "translations-bot",
  syncCount: 2,
};
const app = {
  ...website,
  id: "gitlab-app",
  name: "Mobile app",
  storedName: "Mobile app",
  isDefault: false,
  serverUrl: "https://gitlab.com",
  syncCount: 0,
};

async function askToDisconnect(canvas: ReturnType<typeof within>) {
  await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
  await userEvent.click(
    await canvas.findByRole("button", { name: "Disconnect Website repositories" }),
  );
  return within(
    await screen.findByRole("alertdialog", { name: "Disconnect Website repositories?" }),
  );
}

const meta = {
  title: "Packages/Integrations/Connecting repositories/GitLab",
  component: GitLabServerConnectionPanel,
  args: {
    state: null,
    ...connectionActionsFixture,
    connections: [website, app],
    isLoading: false,
    isError: false,
    outgoingAddresses: <GitLabEgressAddresses addresses={["203.0.113.10"]} isLoading={false} />,
    renderStatus: () => (
      <GitLabConnectionStatus
        check={{ working: true, abilities: null, readsProjects: true }}
        maskedTokenSuffix="••••abcd"
      />
    ),
    onSave: fn(async () => app.id),
    onMakeDefault: fn(async () => {}),
  },
  render: (args) => (
    <ExpandableStory>
      {(state) => <GitLabServerConnectionPanel {...args} {...state} />}
    </ExpandableStory>
  ),
  parameters: { layout: "padded" },
} satisfies Meta<typeof GitLabServerConnectionPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    const mobile = within(await canvas.findByRole("listitem", { name: "Mobile app" }));
    await userEvent.click(mobile.getByRole("button", { name: "Use for chat and automations" }));
    await expect(args.onMakeDefault).toHaveBeenCalledWith(app.id);
  },
};

/** The question says which connection takes over, because this one is the default. */
export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    const question = await askToDisconnect(canvas);
    await expect(question.getByText(/will use Mobile app instead/)).toBeInTheDocument();
    await userEvent.click(question.getByRole("button", { name: "Disconnect GitLab" }));
    await expect(args.onDisconnect).toHaveBeenCalledWith(website.id);
  },
};

export const DisconnectFailed: Story = {
  args: {
    onDisconnect: fn(async () => {
      throw new Error("The server did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    const question = await askToDisconnect(canvas);
    await userEvent.click(question.getByRole("button", { name: "Disconnect GitLab" }));
    await expect(await question.findByRole("alert")).toHaveTextContent(
      "Couldn't disconnect Website repositories",
    );
  },
};

/** Your company's own server needs its address, and shows ours for its allowlist. */
export const AddOwnServer: Story = {
  args: { connections: [] },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Connect" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Add connection" }));
    await userEvent.click(await canvas.findByRole("combobox", { name: "Connect to" }));
    await userEvent.click(
      await screen.findByRole("option", { name: "Your company's GitLab server" }),
    );
    await waitFor(() => expect(canvas.getByText("203.0.113.10")).toBeVisible());
    await userEvent.type(canvas.getByLabelText("Server address"), "https://git.acme.example");
    await userEvent.type(canvas.getByLabelText("Access token"), "a-token");
    await userEvent.click(canvas.getByRole("button", { name: "Check and save" }));
    await expect(args.onSave).toHaveBeenCalledWith(null, {
      name: "",
      serverUrl: "https://git.acme.example",
      accessToken: "a-token",
    });
  },
};

/** The test of an open row said that GitLab no longer accepts the token. */
export const TokenRefused: Story = {
  args: { state: "key-refused" },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Key refused")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reconnect" })).toBeVisible();
  },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { connections: [], isLoading: true } };

export const LoadFailed: Story = { args: { connections: [], isError: true } };
