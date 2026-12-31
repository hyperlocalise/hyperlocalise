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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { SmartlingKeyDialog } from "./smartling-key-dialog";

const KEY_ROUTE = "*/v1/orgs/:organizationSlug/pipes/smartling";
const pipe = {
  provider: "smartling",
  connected: true,
  needsReauthorization: false,
  apiKeyLast4: null,
};

const meta = {
  title: "App/App shell/Smartling key",
  component: SmartlingKeyDialog,
  args: {
    organizationSlug: "northwind",
    open: true,
    onOpenChange: fn(),
    onConnected: fn(),
  },
  parameters: { msw: { handlers: [http.put(KEY_ROUTE, () => HttpResponse.json({ pipe }))] } },
} satisfies Meta<typeof SmartlingKeyDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));
    await waitFor(() => expect(screen.getAllByText("Fill this in.")).toHaveLength(2));
    await userEvent.type(screen.getByLabelText("User identifier"), "test-only-user");
    await userEvent.type(screen.getByLabelText("User secret"), "test-only-secret");
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(args.onConnected).toHaveBeenCalled());
  },
};

/** The reason shows in the dialog, and what the person typed stays. */
export const Refused: Story = {
  parameters: {
    msw: {
      handlers: [
        http.put(KEY_ROUTE, () =>
          HttpResponse.json(
            { error: "smartling_credentials_invalid", message: "Refused" },
            { status: 400 },
          ),
        ),
      ],
    },
  },
  play: async ({ args }) => {
    await userEvent.type(await screen.findByLabelText("User identifier"), "test-only-user");
    await userEvent.type(screen.getByLabelText("User secret"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(screen.getByText(/did not accept this user identifier and secret/)).toBeVisible(),
    );
    await expect(screen.getByLabelText("User secret")).toHaveValue("wrong");
    await expect(args.onConnected).not.toHaveBeenCalled();
  },
};
