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
import { expect, fn, userEvent } from "storybook/test";

import { TmsProviderCredentialPanel } from "./tms-provider-credential-panel";

const credential = {
  displayName: "Crowdin production",
  authMode: "oauth",
  baseUrl: null,
  oauthExpiresAt: "2026-12-31T12:00:00.000Z",
  validationStatus: "connected",
};

const meta = {
  title: "Packages/Integrations/Connecting translation systems/Connection form",
  component: TmsProviderCredentialPanel,
  args: {
    providerKind: "crowdin",
    providerName: "Crowdin",
    oauthScopes: [{ scope: "project", description: "Lists projects and their files." }],
    oauthRedirectUri: "https://app.example.com/oauth/callback",
    isDisconnecting: false,
    onSave: fn(async () => {}),
    onDisconnect: fn(),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof TmsProviderCredentialPanel>;

export default meta;
type Story = StoryObj<typeof meta>;

export const SignInApp: Story = {
  play: async ({ args, canvas }) => {
    const save = canvas.getByRole("button", { name: "Save Crowdin" });
    await userEvent.type(canvas.getByLabelText("Display name"), "Crowdin");
    await expect(save).toBeDisabled();
    await userEvent.type(canvas.getByLabelText("OAuth client ID"), "client");
    await userEvent.type(canvas.getByLabelText("OAuth client secret"), "secret");
    await userEvent.click(save);
    await expect(args.onSave).toHaveBeenCalledWith({
      method: "oauth",
      displayName: "Crowdin",
      oauthClientId: "client",
      oauthClientSecret: "secret",
    });
  },
};

export const Connected: Story = {
  args: { credential },
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

/** Every member uses a token of their own. */
export const PersonalTokens: Story = {
  args: { credential: { ...credential, authMode: "pat" } },
};

export const ApiToken: Story = {
  args: { providerKind: "smartling", providerName: "Smartling", oauthScopes: undefined },
};

export const SaveFailed: Story = {
  args: {
    credential,
    onSave: fn(async () => {
      throw new Error("Crowdin refused these keys.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Save Crowdin settings" }));
    await expect(await canvas.findByRole("alert")).toHaveTextContent("Crowdin refused these keys.");
  },
};
