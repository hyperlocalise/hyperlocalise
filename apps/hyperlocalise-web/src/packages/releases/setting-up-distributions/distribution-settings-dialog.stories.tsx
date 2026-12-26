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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import type { Distribution } from "@/packages/releases/browsing-distributions/distribution";

import { DistributionSettingsDialog } from "./distribution-settings-dialog";

const FILES = [
  { id: "file_1", sourcePath: "apps/mobile/locales/en-US/checkout.json", branchName: "main" },
  { id: "file_2", sourcePath: "apps/mobile/locales/en-US/onboarding.json", branchName: "main" },
  { id: "file_3", sourcePath: "apps/web/locales/en-US/checkout.json", branchName: "main" },
];
const LOCALES = ["en-US", "fr-FR", "de-DE", "ja-JP", "zh-Hant-HK", "sr-Latn-BA"];
const DESTINATIONS = [
  {
    id: "dest_1",
    name: "Northwind production bucket",
    publicBaseUrl: "https://cdn.example.com",
    bucket: "northwind-translations-production-eu",
    region: "eu-central-1",
  },
];

const distribution: Distribution = {
  id: "dist_1",
  name: "Northwind mobile app",
  publicHash: "a".repeat(32),
  format: "json",
  branchName: "main",
  fileIds: ["file_1", "file_2"],
  locales: ["en-US", "fr-FR", "de-DE"],
  destinationId: null,
  destinationName: "Hyperlocalise CDN",
  manifestUrl: "https://ota.example/manifest.json",
  revokedAt: null,
  latestRelease: {
    sequence: 24,
    releasedAt: "2026-11-24T09:30:00.000Z",
    status: "success",
    published: {
      format: "json",
      locales: ["en-US", "fr-FR", "de-DE"],
      files: FILES.slice(0, 2).map((file) => file.sourcePath),
    },
  },
};

const meta = {
  title: "Packages/Releases/Setting up distributions/Settings dialog",
  component: DistributionSettingsDialog,
  args: {
    open: true,
    distribution,
    files: FILES,
    locales: LOCALES,
    destinations: DESTINATIONS,
    canManage: true,
    onOpenChange: () => undefined,
    onSave: async () => {
      throw new Error("Another release of this distribution is running. Try again in a minute.");
    },
  },
} satisfies Meta<typeof DistributionSettingsDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

export const Default: Story = {};

/** What apps lose with the next release is said before saving, and a failed save keeps the changes. */
export const Changed: Story = {
  args: { distribution: { ...distribution, unreleasedChanges: ["format", "locales"] } },
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: /^Languages/ }));
    await userEvent.click(await screen.findByRole("option", { name: /German/ }));
    await userEvent.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
    await userEvent.click(screen.getByRole("combobox", { name: "Format" }));
    await userEvent.click(await screen.findByRole("option", { name: "Android XML" }));
    await expect(await screen.findByText(/^Removed: German/)).toBeInTheDocument();
    await expect(screen.getByText(/^Apps read JSON now/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await expect(await screen.findByText("Changes not saved")).toBeInTheDocument();
  },
};

export const Revoked: Story = {
  args: {
    distribution: { ...distribution, manifestUrl: null, revokedAt: "2026-12-02T10:00:00.000Z" },
  },
};

/** A file of the distribution was removed from the branch, and nothing was released yet. */
export const FileMissing: Story = {
  args: {
    distribution: {
      ...distribution,
      fileIds: ["file_1", "file_gone"],
      manifestUrl: null,
      latestRelease: null,
    },
  },
};
