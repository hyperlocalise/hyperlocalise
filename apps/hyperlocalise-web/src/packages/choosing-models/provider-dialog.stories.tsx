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
import { useState } from "react";
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { ProviderDialog, type ConnectableProvider } from "./provider-dialog";

const OPENAI: ConnectableProvider = {
  id: "openai",
  name: "OpenAI",
  checkedWith: "GPT-5.4 mini",
  usedBy: [],
};
const CONNECTED: ConnectableProvider = { ...OPENAI, connection: { keyHint: "••••8F2A" } };

const meta = {
  title: "Packages/Choosing models/Provider Dialog",
  component: ProviderDialog,
  args: {
    providers: [
      OPENAI,
      { id: "anthropic", name: "Anthropic", checkedWith: "Claude Haiku 4.5", usedBy: [] },
      { id: "gemini", name: "Gemini", checkedWith: "Gemini 3.5 Flash", usedBy: [] },
    ],
    onSave: fn(async () => {}),
    onRemove: fn(async () => {}),
    onClose: fn(),
  },
  render: function Dialog(args) {
    const [providers, setProviders] = useState(args.providers);
    return (
      <ProviderDialog
        {...args}
        providers={providers}
        onSave={async (id, apiKey) => {
          await args.onSave(id, apiKey);
          setProviders((current) =>
            current.map((item) =>
              item.id === id
                ? { ...item, connection: { keyHint: `••••${apiKey.slice(-4)}` } }
                : item,
            ),
          );
        }}
      />
    );
  },
} satisfies Meta<typeof ProviderDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

async function submitKey(key: string) {
  const input = await screen.findByLabelText("API key");
  await userEvent.clear(input);
  await userEvent.type(input, key);
  await userEvent.click(screen.getByRole("button", { name: "Validate and connect" }));
}

export const ChooseProvider: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Anthropic" }));
    await expect(await screen.findByText("Connect Anthropic")).toBeInTheDocument();
  },
};

export const Connect: Story = {
  args: { initialProvider: "openai" },
  play: async ({ args }) => {
    await submitKey(" test-only-1234 ");
    await waitFor(() => expect(screen.getByText("OpenAI connected")).toBeVisible());
    await expect(args.onSave).toHaveBeenCalledWith("openai", "test-only-1234");
    await expect(screen.getByText("••••1234")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "Choose model" }));
    await expect(args.onClose).toHaveBeenCalledWith(true);
  },
};

export const Checking: Story = {
  args: { initialProvider: "openai", onSave: fn(() => new Promise(() => {})) },
  play: async ({ args }) => {
    await submitKey("test-only-1234");
    await expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    await userEvent.keyboard("{Escape}");
    await expect(args.onClose).not.toHaveBeenCalled();
  },
};

export const KeyRejected: Story = {
  args: {
    initialProvider: "openai",
    onSave: fn(async () => {
      throw new Error("rejected");
    }),
  },
  play: async () => {
    await submitKey("wrong");
    await waitFor(() => expect(screen.getByText(/Couldn’t validate this key/)).toBeVisible());
    await userEvent.type(screen.getByLabelText("API key"), "x");
    await expect(screen.queryByText(/Couldn’t validate this key/)).not.toBeInTheDocument();
  },
};

export const Disconnect: Story = {
  args: { providers: [CONNECTED], initialProvider: "openai" },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await expect(await screen.findByText("Disconnect OpenAI?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await expect(args.onRemove).toHaveBeenCalledWith("openai");
    await waitFor(() => expect(args.onClose).toHaveBeenCalled());
  },
};

/** A failed disconnect doesn't follow the person into replacing the key. */
export const DisconnectFailed: Story = {
  args: {
    providers: [CONNECTED],
    initialProvider: "openai",
    onRemove: fn(async () => {
      throw new Error("failed");
    }),
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Disconnect" }));
    await expect(await screen.findByText("Disconnect OpenAI?")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    await waitFor(() => expect(screen.getByText(/Couldn’t disconnect/)).toBeVisible());
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await userEvent.click(await screen.findByRole("button", { name: "Replace key" }));
    await expect(await screen.findByLabelText("API key")).toBeInTheDocument();
    await expect(screen.queryByText(/Couldn’t validate this key/)).not.toBeInTheDocument();
  },
};

export const InUse: Story = {
  args: {
    providers: [{ ...CONNECTED, usedBy: ["Translation", "Proofreading"] }],
    initialProvider: "openai",
  },
  play: async () => {
    await waitFor(() =>
      expect(screen.getByText(/Used by Translation and Proofreading/)).toBeVisible(),
    );
    await expect(screen.queryByRole("button", { name: "Disconnect" })).not.toBeInTheDocument();
  },
};
