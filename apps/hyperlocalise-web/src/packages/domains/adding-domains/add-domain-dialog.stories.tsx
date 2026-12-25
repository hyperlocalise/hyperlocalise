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
import { expect, fn, userEvent, screen, waitFor } from "storybook/test";

import { AddDomainDialog } from "./add-domain-dialog";
import {
  storyAddDomainApi,
  storyMarkets,
  storyPendingDomain as domain,
} from "./adding-domains.fixture";

const meta = {
  title: "Packages/Domains/Adding domains/Add domain dialog",
  component: AddDomainDialog,
  parameters: { layout: "centered" },
  args: {
    open: true,
    api: storyAddDomainApi(),
    markets: storyMarkets,
    onOpenChange: fn(),
    onComplete: fn(),
    projects: [{ id: "project_acme", name: "Acme Website" }],
  },
} satisfies Meta<typeof AddDomainDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Empty: Story = {};

export const DetailsStep: Story = {
  play: async () => {
    await userEvent.type(screen.getByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    await expect(
      await screen.findByRole("heading", { name: "Verify acme.com" }),
    ).toBeInTheDocument();
  },
};

export const ConnectStep: Story = {
  args: { initialStep: "connect", initialLinkedDomain: domain },
};

export const ResearchMarketsStep: Story = {
  args: {
    initialStep: "markets",
    initialLinkedDomain: { ...domain, status: "verified" },
    initialRecommendations: [
      {
        marketId: "france-fr",
        organicCount: 1200,
        organicEtv: 860,
        top10Count: 14,
        hasOrganicVisibility: true,
      },
      {
        marketId: "germany-de",
        organicCount: 400,
        organicEtv: 210,
        top10Count: 3,
        hasOrganicVisibility: false,
      },
      {
        marketId: "italy-it",
        organicCount: 180,
        organicEtv: 95,
        top10Count: 0,
        hasOrganicVisibility: false,
      },
      {
        marketId: "spain-es",
        organicCount: 60,
        organicEtv: 32,
        top10Count: 0,
        hasOrganicVisibility: false,
      },
    ],
    initialSelectedMarketIds: ["france-fr"],
  },
};

export const ProjectStep: Story = {
  args: {
    initialStep: "project",
    initialLinkedDomain: { ...domain, status: "verified" },
    initialRecommendations: [
      {
        marketId: "france-fr",
        organicCount: 1200,
        organicEtv: 860,
        top10Count: 14,
        hasOrganicVisibility: true,
      },
    ],
    initialSelectedMarketIds: ["france-fr"],
  },
};

export const NoMarketsSelected: Story = {
  args: {
    initialStep: "markets",
    initialLinkedDomain: { ...domain, status: "verified" },
    initialRecommendations: [],
    initialSelectedMarketIds: [],
  },
  play: async () => {
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Select at least one market to continue.",
    );
    await expect(screen.getByRole("button", { name: "Continue to project" })).toBeDisabled();
  },
};

export const FullJourney: Story = {
  play: async ({ args }) => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(async () =>
      expect(await screen.findByRole("heading", { name: "Verify acme.com" })).toBeVisible(),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await expect(
      await screen.findByRole("heading", { name: "Choose research markets" }),
    ).toBeInTheDocument();
    await expect(await screen.findByText("French (France)")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Continue to project" }));
    await userEvent.click(await screen.findByRole("button", { name: "Add selected markets" }));
    await waitFor(() =>
      expect(args.onComplete).toHaveBeenCalledWith(expect.objectContaining({ status: "verified" })),
    );
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};

export const MarketResearchLoading: Story = {
  args: {
    api: storyAddDomainApi({
      recommendMarkets: () => new Promise(() => {}),
    }),
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(async () =>
      expect(await screen.findByRole("heading", { name: "Verify acme.com" })).toBeVisible(),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await expect(
      await screen.findByRole("button", { name: "Finding recommended markets…" }),
    ).toHaveAttribute("aria-busy", "true");
  },
};

export const MarketResearchFailed: Story = {
  args: {
    api: storyAddDomainApi({
      recommendMarkets: () =>
        Promise.reject(new Error("Market research is temporarily unavailable.")),
    }),
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await waitFor(async () =>
      expect(await screen.findByRole("heading", { name: "Verify acme.com" })).toBeVisible(),
    );
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await expect(
      await screen.findByText("Market research is temporarily unavailable."),
    ).toBeInTheDocument();
  },
};

export const DuplicateDomain: Story = {
  args: { existingDomains: [{ ...domain, status: "verified" }] },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await expect(
      await screen.findAllByText(
        "This domain is already linked. Edit its research markets instead.",
      ),
    ).not.toHaveLength(0);
  },
};

export const StartClaimError: Story = {
  args: {
    api: storyAddDomainApi({
      createLinkedDomain: () => Promise.reject(new Error("This domain is already claimed.")),
    }),
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await expect(await screen.findAllByText("This domain is already claimed.")).not.toHaveLength(0);
  },
};
