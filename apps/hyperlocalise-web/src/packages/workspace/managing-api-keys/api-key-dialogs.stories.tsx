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
import { expect, fn, screen } from "storybook/test";

import { CreateApiKeyDialog, EditApiKeyDialog, RevokeApiKeyDialog } from "./api-key-dialogs";
import type { ApiKey } from "./api-keys";

const available = ["jobs:read", "jobs:write", "files:read", "files:write", "memories:read"];
const apiKey: ApiKey = {
  id: "key_1",
  name: "Production CI for the storefront, the help center and the emails",
  keyPrefix: "hl_AbCd",
  permissions: ["jobs:read", "files:read", "memories:write"],
  lastUsedAt: "2026-12-20T09:00:00.000Z",
  revokedAt: null,
  createdAt: "2026-08-01T15:30:00.000Z",
  owner: { userId: "user_1", email: "ana.ruiz@example.com", firstName: "Ana", lastName: "Ruiz" },
};

const meta = {
  title: "Packages/Workspace/Managing API keys/Dialogs",
  component: CreateApiKeyDialog,
  args: { available, onClose: fn(), onCreate: fn(async () => {}) },
} satisfies Meta<typeof CreateApiKeyDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** This person can't give every permission, and the dialog says so. */
export const Create: Story = {
  play: async ({ args, userEvent }) => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Key name" }), "Staging CI");
    await expect(screen.getByRole("checkbox", { name: "reports:read" })).toBeDisabled();
    await expect(screen.queryByRole("checkbox", { name: "evals:read" })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Create key" }));
    await expect(args.onCreate).toHaveBeenCalledWith({
      name: "Staging CI",
      permissions: available,
    });
  },
};

/** A manager's dialog in a workspace with evals, which has a line for them. */
export const WithEvals: Story = {
  args: {
    available: [...available, "memories:write", "reports:read", "evals:read", "evals:write"],
  },
  play: async () => {
    await expect(await screen.findByRole("checkbox", { name: "evals:write" })).toBeChecked();
  },
};

/** The line of evals stays while someone takes them away, though they can't be given here. */
export const EditTakesEvalsAway: Story = {
  render: () => (
    <EditApiKeyDialog
      apiKey={{ ...apiKey, permissions: ["jobs:read", "evals:read"] }}
      available={available}
      onClose={fn()}
      onSave={fn(async () => {})}
    />
  ),
  play: async ({ userEvent }) => {
    const evals = await screen.findByRole("checkbox", { name: "evals:read" });
    await userEvent.click(evals);
    await expect(evals).not.toBeChecked();
    await expect(evals).toBeInTheDocument();
  },
};

/** The key can write memories, which this person may only take away. */
export const Edit: Story = {
  render: () => (
    <EditApiKeyDialog
      apiKey={apiKey}
      available={available}
      onClose={fn()}
      onSave={fn(async () => {})}
    />
  ),
  play: async () => {
    await expect(await screen.findByRole("checkbox", { name: "memories:write" })).toBeEnabled();
  },
};

export const RevokeRefused: Story = {
  render: () => (
    <RevokeApiKeyDialog
      apiKey={apiKey}
      onClose={fn()}
      onRevoke={async () => {
        throw new Error("Only a workspace admin can revoke this key.");
      }}
    />
  ),
  play: async ({ userEvent }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Revoke key" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("Only a workspace admin");
  },
};
