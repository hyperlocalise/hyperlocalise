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

import {
  loaded,
  loading,
  notLoaded,
} from "@/packages/releases/browsing-distributions/release-load.fixture";

import type { AppIntegration } from "./app-integration";
import { DistributionIntegration } from "./distribution-integration";

const HASH = "9f2c4b7a1e5d48c6b3a0f7e2d1c94b86";
const BASE_URL = "https://ota.example";

const integration: AppIntegration = {
  baseUrl: BASE_URL,
  hosted: true,
  publicHash: HASH,
  manifestUrl: `${BASE_URL}/${HASH}/manifest.json`,
  sequence: 24,
  timestamp: 1_795_512_600,
  format: "json",
  locales: ["fr-FR", "ja-JP"].map((locale) => ({
    locale,
    files: ["/checkout.json", "/home.json"].map((path) => ({
      path,
      url: `${BASE_URL}/${HASH}/${locale}${path}`,
    })),
  })),
};

const meta = {
  title: "Packages/Releases/Connecting apps/Integration",
  component: DistributionIntegration,
  args: {
    integration: loaded(integration),
    isRevoked: false,
    branchName: "main",
    links: {
      hyperlabKeys: <a href="#keys" />,
      hyperlabFlags: <a href="#flags" />,
      storage: <a href="#storage" />,
    },
    onReview: fn(),
    onTestAccess: fn(async () => [
      { url: integration.manifestUrl, status: "ok" as const, allowsBrowsers: true },
    ]),
  },
} satisfies Meta<typeof DistributionIntegration>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas, args }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Test access" }));
    await expect(await canvas.findByText("Apps can read this release")).toBeInTheDocument();
    await expect(args.onTestAccess).toHaveBeenCalledWith("fr-FR");
  },
};

/** The workspace's own storage refuses one file. */
export const OwnStorage: Story = {
  args: {
    integration: loaded({ ...integration, hosted: false, format: "android-xml" }),
    onTestAccess: fn(async () => [
      { url: integration.manifestUrl, status: "denied" as never, allowsBrowsers: false },
    ]),
  },
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Test access" }));
    await expect(await canvas.findByText("Apps cannot read every file")).toBeInTheDocument();
  },
};

export const NothingLive: Story = { args: { integration: loaded(null) } };

export const Revoked: Story = { args: { isRevoked: true } };

export const Loading: Story = { args: { integration: loading } };

export const NotLoaded: Story = {
  args: { integration: notLoaded("The manifest could not be read.") },
};
