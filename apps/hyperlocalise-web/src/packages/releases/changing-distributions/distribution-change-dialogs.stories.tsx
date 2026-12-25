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

import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";
import { loaded } from "@/packages/releases/browsing-distributions/release-load.fixture";

import { DistributionRefusal } from "./distribution-change";
import {
  MoveDistributionDialog,
  RevokeDistributionDialog,
  RotateHashDialog,
} from "./distribution-change-dialogs";
import { experimentLinkFixture, impactFixture } from "./distribution-impact.fixture";

const HASH = "9f2c4b7a1e5d48c6b3a0f7e2d1c94b86";
const NEW_HASH = "3b8e1d6f0a2c47e9958d7b4c6f1e0a32";
const LIVE_URL = `https://ota.example/${HASH}/manifest.json`;
const distribution = { ...liveDistribution, publicHash: HASH, manifestUrl: LIVE_URL };

const changed = {
  distribution: {
    ...distribution,
    publicHash: NEW_HASH,
    manifestUrl: `https://ota.example/${NEW_HASH}/manifest.json`,
  },
  previousManifestUrl: LIVE_URL,
  cachePurge: "purged",
  cleanup: "done",
} as const;

const args = {
  distribution,
  impact: loaded(impactFixture),
  renderExperimentLink: experimentLinkFixture,
  onClose: fn(),
  onChanged: async () => undefined,
};

const meta = {
  title: "Packages/Releases/Changing distributions/Change dialogs",
  component: RotateHashDialog,
  parameters: { layout: "fullscreen" },
  args: { ...args, onRotate: fn(async () => changed) },
} satisfies Meta<typeof RotateHashDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Rotate: Story = {};

/** The new hash and URL take the place of the question. */
export const Rotated: Story = {
  play: async ({ args: { onRotate } }) => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Rotate hash" }));
    await expect(await dialog.findByText(NEW_HASH)).toBeInTheDocument();
    await expect(onRotate).toHaveBeenCalledWith({ publicHash: HASH });
    await expect(dialog.getByRole("heading", { name: "Hash rotated" })).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Close" })).toHaveFocus();
  },
};

/** No answer came back, so it neither says that nothing changed nor offers to try again. */
export const NotConfirmed: Story = {
  args: {
    onRotate: fn(async (): Promise<typeof changed> => {
      throw new Error("The request timed out.");
    }),
  },
  play: async () => {
    const dialog = within(await screen.findByRole("alertdialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Rotate hash" }));
    await expect(await dialog.findByText("Couldn't confirm the result")).toBeInTheDocument();
    await expect(dialog.queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  },
};

export const Revoke: Story = {
  render: () => <RevokeDistributionDialog {...args} onRevoke={async () => changed} />,
};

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

const renderMove = (onMove: () => Promise<typeof changed>) => (
  <MoveDistributionDialog
    {...args}
    distribution={{ ...distribution, destinationId: "dest_1" }}
    destinations={destinations}
    hostedPublicBaseUrl="https://ota.example"
    onMove={onMove}
  />
);

export const Move: Story = {
  render: () => renderMove(async () => changed),
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Copy and move" }));
    await expect(await dialog.findByText("Choose where to move it")).toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: /^Move to/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Hyperlocalise CDN/ }));
    await expect(await dialog.findByText("URL after the move")).toBeInTheDocument();
    await expect(dialog.queryByText("Choose where to move it")).not.toBeInTheDocument();
  },
};

export const NotMoved: Story = {
  render: () =>
    renderMove(async () => {
      throw new DistributionRefusal("https://ota.example doesn't serve the copied files yet.");
    }),
  play: async (context) => {
    await Move.play?.(context);
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Copy and move" }));
    await expect(await dialog.findByText("Nothing changed")).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Try again" })).toBeEnabled();
  },
};

export const Moved: Story = {
  render: () => renderMove(async () => changed),
  play: async (context) => {
    await Move.play?.(context);
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "Copy and move" }));
    await expect(await dialog.findByText("Previous manifest URL")).toBeInTheDocument();
  },
};
