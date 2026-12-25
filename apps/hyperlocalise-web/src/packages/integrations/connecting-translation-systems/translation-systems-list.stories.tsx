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
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { serviceFixture } from "@/packages/integrations/browsing-integrations/connections.fixture";

import { TranslationSystemsList } from "./translation-systems-list";

const crowdin = {
  kind: "crowdin" as const,
  ...serviceFixture("Crowdin", "Projects and jobs of Crowdin"),
  oauthRedirectUri: "https://app.example.com/oauth/callback",
};
const credential = {
  displayName: "Crowdin production",
  authMode: "oauth",
  baseUrl: null,
  oauthExpiresAt: null,
  validationStatus: "connected",
};

const meta = {
  title: "Packages/Integrations/Connecting translation systems/Translation systems",
  component: TranslationSystemsList,
  args: {
    systems: [
      { kind: "native", ...serviceFixture("Projects & files", "Translate in Hyperlocalise") },
      { ...crowdin, credential },
      { ...crowdin, kind: "phrase", ...serviceFixture("Phrase", "Projects and jobs of Phrase") },
      {
        ...crowdin,
        kind: "smartling",
        ...serviceFixture("Smartling", "Enterprise programs"),
        comingSoon: true,
      },
    ],
    activeKind: "crowdin",
    canManage: true,
    isLoading: false,
    projectsLink: <a href="#projects" aria-label="View projects" />,
    onSave: fn(async () => {}),
    onDisconnect: fn(async () => {}),
  },
  parameters: { layout: "padded" },
} satisfies Meta<typeof TranslationSystemsList>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Connected: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await expect(await canvas.findByDisplayValue("Crowdin production")).toBeInTheDocument();
  },
};

export const Disconnect: Story = {
  play: async ({ args, canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect" }));
    const question = within(await screen.findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: "Disconnect Crowdin" }));
    await expect(args.onDisconnect).toHaveBeenCalledWith("crowdin");
  },
};

export const DisconnectFailed: Story = {
  args: {
    onDisconnect: fn(async () => {
      throw new Error("The server did not answer.");
    }),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Manage" }));
    await userEvent.click(await canvas.findByRole("button", { name: "Disconnect" }));
    const question = within(await screen.findByRole("alertdialog"));
    await userEvent.click(question.getByRole("button", { name: "Disconnect Crowdin" }));
    await expect(await question.findByRole("alert")).toHaveTextContent(
      "The server did not answer.",
    );
  },
};

export const NothingConnected: Story = {
  args: { systems: [crowdin], activeKind: null },
};

export const ReadOnly: Story = { args: { canManage: false } };

export const Loading: Story = { args: { systems: [crowdin], activeKind: null, isLoading: true } };

/** The system refused the sign-in when it was last tested. */
export const SignInExpired: Story = {
  args: {
    systems: [{ ...crowdin, credential: { ...credential, validationStatus: "error" } }],
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Sign-in expired")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Reconnect" })).toBeVisible();
  },
};
