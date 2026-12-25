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
import { expect, screen, userEvent, waitFor } from "storybook/test";

import { CreateDistributionDialog } from "./create-distribution-dialog";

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

const meta = {
  title: "App/Releases/New distribution dialog",
  component: CreateDistributionDialog,
  args: {
    scope: { organizationSlug: "acme", projectId: "project_1" },
    data: {
      distributions: [],
      files: FILES,
      branches: [
        { name: "main", title: null },
        {
          name: "feature/checkout-redesign-for-the-spring-campaign",
          title: "Checkout redesign for the spring campaign",
        },
      ],
      locales: LOCALES,
      destinations: DESTINATIONS,
      hostedPublicBaseUrl: "https://ota.example",
    },
    canConnectStorage: true,
    onDestinationAdded: async () => undefined,
    onClose: () => undefined,
    onCreated: async () => undefined,
  },
} satisfies Meta<typeof CreateDistributionDialog>;

export default meta;

type Story = StoryObj<typeof meta>;

async function choose(name: RegExp, options: readonly RegExp[]) {
  await userEvent.click(await screen.findByRole("button", { name }));
  for (const option of options) {
    await userEvent.click(await screen.findByRole("option", { name: option }));
  }
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByRole("option")).toBeNull());
}

export const Default: Story = {};

export const Filled: Story = {
  play: async () => {
    await userEvent.type(
      await screen.findByRole("textbox", { name: "Name" }),
      "Northwind mobile app, checkout and onboarding",
    );
    await choose(/^Source files/, [/nboarding/, /mobile.*checkout/]);
    await choose(/^Locales/, [/French/, /Chinese/, /Serbian/]);
    await userEvent.click(screen.getByRole("button", { name: /^Destination/ }));
    await userEvent.click(await screen.findByRole("option", { name: /Northwind/ }));
    await expect(screen.getByText(/^6 JSON files and a manifest/)).toBeInTheDocument();
  },
};

export const ChoicesMissing: Story = {
  play: async () => {
    await userEvent.click(await screen.findByRole("button", { name: "Create distribution" }));
    await expect(screen.getByText("Enter a name.")).toBeInTheDocument();
    await expect(screen.getByText("Select at least one source file.")).toBeInTheDocument();
    await expect(screen.getByText("Select at least one locale.")).toBeInTheDocument();
  },
};

/** Two files with one name, and keys that Android would merge. */
export const Conflicts: Story = {
  parameters: {
    msw: {
      handlers: [
        http.post("*/ota-distributions/check", () =>
          HttpResponse.json({
            check: {
              resourceNameCollisions: [
                {
                  name: "checkout_pay_now",
                  keys: ["checkout.pay.now", "checkout/pay-now"],
                  sourcePath: "apps/mobile/locales/en-US/checkout.json",
                },
              ],
            },
          }),
        ),
      ],
    },
  },
  play: async () => {
    await choose(/^Source files/, [/mobile.*checkout/, /web.*checkout/]);
    await userEvent.click(screen.getByRole("combobox", { name: "Format" }));
    await userEvent.click(await screen.findByRole("option", { name: "Android XML" }));
    await expect(await screen.findByText(/become checkout_pay_now/)).toBeInTheDocument();
    await expect(screen.getByText(/export as checkout.json/)).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Create distribution" })).toBeDisabled();
  },
};
