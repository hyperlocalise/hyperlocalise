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

import { ApiKeySettingsPageContent } from "./api-keys-page-content";

const BASE = "*/v1/orgs/:organizationSlug/api-keys";
const ALL = ["jobs:read", "jobs:write", "files:read", "files:write", "memories:read"];

const apiKey = {
  id: "key_1",
  name: "Production CI for the storefront, the help center and the emails",
  keyPrefix: "hl_AbCd",
  permissions: ["jobs:read", "files:read", "files:write", "memories:write"],
  lastUsedAt: "2026-12-20T09:00:00.000Z",
  revokedAt: null,
  createdAt: "2026-08-01T15:30:00.000Z",
  owner: {
    userId: "user_1",
    email: "ana.ruiz@example.com",
    firstName: "Ana",
    lastName: "Ruiz",
  },
};

const meta = {
  title: "App/Settings/API key dialogs",
  component: ApiKeySettingsPageContent,
  args: { organizationSlug: "acme" },
  parameters: {
    layout: "padded",
    msw: {
      handlers: [
        http.get(BASE, () => HttpResponse.json({ apiKeys: [apiKey], grantablePermissions: ALL })),
        http.post(BASE, () =>
          HttpResponse.json(
            { apiKey: { ...apiKey, key: "hl_example_4f7Qm2Zx9Lr1Vt8Bn3Kc6Wd0Ys5Hg7Jp2Ua4Ee" } },
            { status: 201 },
          ),
        ),
        http.delete(`${BASE}/:apiKeyId`, () =>
          HttpResponse.json(
            { error: "forbidden", message: "Only a workspace admin can revoke this key." },
            { status: 403 },
          ),
        ),
      ],
    },
  },
} satisfies Meta<typeof ApiKeySettingsPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

async function open(canvas: ReturnType<typeof within>, name: string, role = "dialog") {
  const button = await canvas.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  return within(await screen.findByRole(role));
}

/** A translator can't give every permission, and the dialog says so. */
export const Create: Story = {
  play: async ({ canvas }) => {
    const dialog = await open(canvas, "Create key");
    await expect(dialog.getByRole("checkbox", { name: "jobs:write" })).toBeChecked();
    await expect(dialog.getByRole("checkbox", { name: "reports:read" })).toBeDisabled();
  },
};

export const NothingChosen: Story = {
  play: async ({ canvas }) => {
    const dialog = await open(canvas, "Create key");
    for (const scope of ALL) {
      await userEvent.click(dialog.getByRole("checkbox", { name: scope }));
    }
    await userEvent.click(dialog.getByRole("button", { name: "Create key" }));
    await expect(dialog.getByText("Enter a key name.")).toBeInTheDocument();
    await expect(dialog.getByText("Choose at least one permission.")).toBeInTheDocument();
  },
};

export const Created: Story = {
  play: async ({ canvas }) => {
    const dialog = await open(canvas, "Create key");
    await userEvent.type(dialog.getByRole("textbox", { name: "Key name" }), "Staging CI{Enter}");
    await expect(await screen.findByText(/^hl_example_/)).toBeInTheDocument();
  },
};

/** The key can write memories, which this person may only take away. */
export const Edit: Story = {
  play: async ({ canvas }) => {
    const dialog = await open(canvas, "Edit");
    await expect(dialog.getByRole("checkbox", { name: "memories:write" })).toBeEnabled();
  },
};

export const RevokeRefused: Story = {
  play: async ({ canvas }) => {
    const dialog = await open(canvas, "Revoke", "alertdialog");
    await userEvent.click(dialog.getByRole("button", { name: "Revoke key" }));
    await expect(await dialog.findByRole("alert")).toHaveTextContent(
      "Only a workspace admin can revoke this key.",
    );
  },
};
