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
import { expect, fn, userEvent, screen } from "storybook/test";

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
  play: async ({ args }) => {
    const save = screen.getByRole("button", { name: "Save Crowdin" });
    await userEvent.type(screen.getByLabelText("Display name"), "Crowdin");
    await expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("OAuth client ID"), "client");
    await userEvent.type(screen.getByLabelText("OAuth client secret"), "secret");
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
  play: async ({ args }) => {
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await expect(args.onDisconnect).toHaveBeenCalled();
  },
};

/** Every member uses a token of their own. */
export const PersonalTokens: Story = {
  args: { credential: { ...credential, authMode: "pat" } },
};

/** Phrase signs people in with an OAuth app that the workspace registered. */
export const PhraseOAuthApp: Story = {
  args: { providerKind: "phrase", providerName: "Phrase", oauthScopes: undefined },
  play: async ({ args }) => {
    const save = screen.getByRole("button", { name: "Save Phrase" });
    await userEvent.type(screen.getByLabelText("Display name"), "Phrase");
    await userEvent.type(screen.getByLabelText("OAuth client ID"), "client-id");
    await expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("OAuth client secret"), "client-secret");
    await userEvent.click(save);
    await expect(args.onSave).toHaveBeenCalledWith({
      method: "oauth",
      displayName: "Phrase",
      oauthClientId: "client-id",
      oauthClientSecret: "client-secret",
    });
  },
};

/** Every member signs in with an account of their own, so there is no secret to save. */
export const MemberAccounts: Story = {
  args: { providerKind: "lokalise", providerName: "Lokalise", oauthScopes: undefined },
  play: async ({ args }) => {
    const save = screen.getByRole("button", { name: "Save Lokalise" });
    await expect(save).toBeDisabled();
    await userEvent.type(screen.getByLabelText("Display name"), "Lokalise");
    await userEvent.click(save);
    await expect(args.onSave).toHaveBeenCalledWith({
      method: "member_accounts",
      displayName: "Lokalise",
    });
  },
};

/** Every member adds a key of their own. */
export const MemberKeys: Story = {
  args: { providerKind: "smartling", providerName: "Smartling", oauthScopes: undefined },
};

export const SaveFailed: Story = {
  args: {
    credential,
    onSave: fn(async () => {
      throw new Error("Crowdin refused these keys.");
    }),
  },
  play: async () => {
    await userEvent.click(screen.getByRole("button", { name: "Save Crowdin settings" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent("Crowdin refused these keys.");
  },
};
