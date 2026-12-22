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
import { delay, http, HttpResponse } from "msw";
import { expect, fn, screen, userEvent } from "storybook/test";

import { QaSendToLinearMenu } from "./qa-send-to-linear-menu";

function teamsHandlers(teams: Array<{ id: string; key: string; name: string }>) {
  return [
    http.get("*/v1/orgs/:organizationSlug/linear/teams", () => HttpResponse.json({ teams })),
    http.post("*/v1/orgs/:organizationSlug/linear/qa-finding-issues", () =>
      HttpResponse.json(
        {
          issues: [{ findingId: "f1", identifier: "ENG-1", url: "https://linear.app/i/ENG-1" }],
          failedCount: 0,
          skippedCount: 0,
        },
        { status: 201 },
      ),
    ),
  ];
}

function teamsErrorHandlers(error: string, status: number) {
  return [
    http.get("*/v1/orgs/:organizationSlug/linear/teams", () =>
      HttpResponse.json({ error, message: error }, { status }),
    ),
  ];
}

const meta = {
  title: "App/QA/Send to Linear",
  component: QaSendToLinearMenu,
  args: {
    organizationSlug: "acme",
    findingIds: ["f1"],
    disabled: false,
    onSent: fn(),
  },
} satisfies Meta<typeof QaSendToLinearMenu>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Teams: Story = {
  parameters: {
    msw: {
      handlers: teamsHandlers([
        { id: "t1", key: "ENG", name: "Engineering" },
        { id: "t2", key: "LOC", name: "Localization" },
      ]),
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Linear" }));
    await expect(await screen.findByText("Engineering")).toBeVisible();
  },
};

export const NoTeams: Story = {
  parameters: { msw: { handlers: teamsHandlers([]) } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Linear" }));
    await expect(await screen.findByText("No Linear teams found")).toBeVisible();
  },
};

export const NotConnected: Story = {
  parameters: { msw: { handlers: teamsErrorHandlers("linear_not_connected", 400) } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Linear" }));
    await expect(
      await screen.findByText("Connect your Linear account to send findings there."),
    ).toBeVisible();
    await expect(screen.getByText("Connect Linear")).toBeVisible();
  },
};

export const LoadFailed: Story = {
  parameters: { msw: { handlers: teamsErrorHandlers("linear_request_failed", 503) } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Linear" }));
    await expect(await screen.findByText("Could not load Linear teams.")).toBeVisible();
  },
};

export const TooMany: Story = {
  args: { findingIds: Array.from({ length: 26 }, (_, index) => `f${index}`) },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Linear" }));
    await expect(
      await screen.findByText("Select 25 findings or fewer to send them to Linear."),
    ).toBeVisible();
  },
};

export const Loading: Story = {
  parameters: {
    msw: {
      handlers: [
        http.get("*/v1/orgs/:organizationSlug/linear/teams", async () => {
          await delay("infinite");
          return HttpResponse.json({});
        }),
      ],
    },
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Send to Linear" }));
    await expect(await screen.findByText("Loading teams…")).toBeVisible();
  },
};

export const NothingSelected: Story = {
  args: { findingIds: [] },
  parameters: { msw: { handlers: [] } },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("button", { name: "Send to Linear" })).toBeDisabled();
  },
};
