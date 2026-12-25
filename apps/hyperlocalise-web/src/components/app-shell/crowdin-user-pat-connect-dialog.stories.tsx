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

import { CrowdinUserPatConnectDialog } from "./crowdin-user-pat-connect-dialog";

const TOKEN_ROUTE =
  "*/api/orgs/:organizationSlug/external-tms-provider-credential/crowdin/user/pat";

const meta = {
  title: "App/App shell/Crowdin token",
  component: CrowdinUserPatConnectDialog,
  args: {
    organizationSlug: "northwind",
    open: true,
    onOpenChange: fn(),
    onConnected: fn(),
  },
  parameters: { msw: { handlers: [http.post(TOKEN_ROUTE, () => HttpResponse.json({}))] } },
} satisfies Meta<typeof CrowdinUserPatConnectDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Connect" }));
    await waitFor(() => expect(screen.getByText("Paste your token.")).toBeVisible());
    await userEvent.type(screen.getByLabelText("Personal access token"), "test-only-1234");
    await expect(screen.queryByText("Paste your token.")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() => expect(args.onConnected).toHaveBeenCalled());
  },
};

/** The reason shows in the dialog, and the token stays. */
export const Refused: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post(TOKEN_ROUTE, () =>
          HttpResponse.json(
            { error: "invalid_token", message: "Crowdin did not accept this token." },
            { status: 422 },
          ),
        ),
      ],
    },
  },
  play: async ({ args }) => {
    await userEvent.type(await screen.findByLabelText("Personal access token"), "wrong");
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    await waitFor(() =>
      expect(screen.getByText("Crowdin did not accept this token.")).toBeVisible(),
    );
    await expect(screen.getByLabelText("Personal access token")).toHaveValue("wrong");
    await expect(args.onConnected).not.toHaveBeenCalled();
  },
};
