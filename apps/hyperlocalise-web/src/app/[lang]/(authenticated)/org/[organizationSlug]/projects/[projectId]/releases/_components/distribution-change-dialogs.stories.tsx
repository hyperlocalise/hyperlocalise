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
import { expect, fn, screen, userEvent, waitFor, within } from "storybook/test";

import {
  MoveDistributionDialog,
  RevokeDistributionDialog,
  RotateHashDialog,
} from "./distribution-change-dialogs";
import { deliveryDistribution } from "./distribution-delivery.fixture";

const HASH = "9f2c4b7a1e5d48c6b3a0f7e2d1c94b86";
const NEW_HASH = "3b8e1d6f0a2c47e9958d7b4c6f1e0a32";
const LIVE_URL = `https://ota.example/${HASH}/manifest.json`;
const API = "*/api/orgs/acme/projects/project_1/ota-distributions/dist_1";
const distribution = { ...deliveryDistribution, publicHash: HASH, manifestUrl: LIVE_URL };

const changed = {
  distribution: {
    ...distribution,
    publicHash: NEW_HASH,
    manifestUrl: `https://ota.example/${NEW_HASH}/manifest.json`,
  },
  previousManifestUrl: LIVE_URL,
  cachePurge: "purged",
  cleanup: "done",
};

const impact = http.get(`${API}/impact`, () =>
  HttpResponse.json({
    impact: {
      live: { receipt: { releaseId: "release_23", sequence: 23, manifestUrl: LIVE_URL } },
      experiments: [
        {
          id: "exp_1",
          name: "Japan checkout headline",
          status: "active",
          startAt: "2026-12-01T00:00:00.000Z",
          endAt: "2099-01-01T00:00:00.000Z",
          variantKeys: ["new-headline"],
        },
        {
          id: "exp_2",
          name: "Shorter onboarding copy for returning visitors in the Nordics",
          status: "draft",
          startAt: "2099-01-01T00:00:00.000Z",
          endAt: "2099-02-01T00:00:00.000Z",
          variantKeys: ["short-copy", "shortest-copy-without-a-name"],
        },
      ],
    },
  }),
);

const answers = (status: number, body: Record<string, unknown>) => ({
  msw: {
    handlers: [http.post(`${API}/:change`, () => HttpResponse.json(body, { status })), impact],
  },
});

const args = {
  scope: { organizationSlug: "acme", projectId: "project_1" },
  distribution,
  onClose: fn(),
  onChanged: async () => undefined,
};

const meta = {
  title: "App/Releases/Change dialogs",
  component: RotateHashDialog,
  parameters: {
    layout: "fullscreen",
    nextjs: { appDirectory: true },
    ...answers(200, changed),
  },
  args,
} satisfies Meta<typeof RotateHashDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Rotate: Story = {};

/** The new hash and URL take the place of the question. */
export const Rotated: Story = {
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await dialog.findByRole("link", { name: "Japan checkout headline" });
    await userEvent.click(dialog.getByRole("button", { name: "Rotate hash" }));
    await expect(await dialog.findByText(NEW_HASH)).toBeInTheDocument();
    await expect(dialog.getByRole("heading", { name: "Hash rotated" })).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Close" })).toHaveFocus();
  },
};

/** No answer came back, so it neither says that nothing changed nor offers to try again. */
export const NotConfirmed: Story = {
  parameters: answers(504, {}),
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await dialog.findByRole("link", { name: "Japan checkout headline" });
    await userEvent.click(dialog.getByRole("button", { name: "Rotate hash" }));
    await expect(await dialog.findByText("Couldn't confirm the result")).toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  },
};

export const Revoke: Story = { render: () => <RevokeDistributionDialog {...args} /> };

const destinations = [
  {
    id: "dest_1",
    name: "EU bucket",
    publicBaseUrl: "https://eu.example.com/i18n/",
    bucket: "acme-eu",
    region: "eu-west-1",
  },
  {
    id: "dest_2",
    name: "Northwind Industries Holdings, production bucket for Asia Pacific",
    publicBaseUrl: "https://translations.apac.northwind-industries-holdings.example.com/live/",
    bucket: "northwind-apac",
    region: "ap-southeast-2",
  },
];

const renderMove = () => (
  <MoveDistributionDialog
    {...args}
    distribution={{ ...distribution, destinationId: "dest_1" }}
    destinations={destinations}
    hostedPublicBaseUrl="https://ota.example"
  />
);

export const Move: Story = {
  render: renderMove,
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await dialog.findByRole("link", { name: "Japan checkout headline" });
    await userEvent.click(dialog.getByRole("button", { name: "Copy and move" }));
    await expect(await dialog.findByText("Choose where to move it")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Move to/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Hyperlocalise CDN/ }));
    await expect(await dialog.findByText("URL after the move")).toBeInTheDocument();
    await expect(dialog.queryByText("Choose where to move it")).not.toBeInTheDocument();
  },
};

export const NotMoved: Story = {
  render: renderMove,
  parameters: answers(409, {
    error: "move_public_url_unverified",
    message: "https://ota.example doesn't serve the copied files yet.",
  }),
  play: async (context) => {
    await Move.play?.(context);
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Copy and move" }));
    await expect(await dialog.findByText("Nothing changed")).toBeInTheDocument();
    // What it affects is read again first.
    await waitFor(() => expect(dialog.getByRole("button", { name: "Try again" })).toBeEnabled());
  },
};

export const Moved: Story = {
  render: renderMove,
  play: async (context) => {
    await Move.play?.(context);
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Copy and move" }));
    await expect(await dialog.findByText("Previous manifest URL")).toBeInTheDocument();
  },
};
