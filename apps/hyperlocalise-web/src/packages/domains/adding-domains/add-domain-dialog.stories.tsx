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

/** The domain goes to a new project, to one that is there, or to none. */
export const ChooseProject: Story = {
  args: { ...ResearchMarketsStep.args },
  play: async () => {
    await userEvent.click(
      await screen.findByRole("button", { name: "Project: New project acme.com" }),
    );
    await userEvent.click(await screen.findByRole("option", { name: /Acme Website/ }));
    await expect(
      await screen.findByRole("button", { name: "Project: Acme Website" }),
    ).toBeInTheDocument();
  },
};

/** Changes only the markets of a domain that is there already. No numbers are loaded for it. */
export const EditLocales: Story = {
  args: {
    mode: "edit",
    initialStep: "markets",
    initialLinkedDomain: { ...domain, status: "verified", marketIds: ["france-fr", "japan-ja"] },
  },
};

export const FindMarket: Story = {
  args: { ...ResearchMarketsStep.args },
  play: async () => {
    const search = await screen.findByRole("searchbox", { name: "Search markets…" });
    await userEvent.type(search, "germ");
    await expect(screen.getAllByRole("checkbox")).toHaveLength(1);
    await userEvent.clear(search);
    await userEvent.type(search, "atlantis");
    await expect(screen.getByText("No market matches “atlantis”.")).toBeInTheDocument();
  },
};

/** The last step checks who owns the domain. What was published is one step back. */
export const NotVerified: Story = {
  args: {
    ...ResearchMarketsStep.args,
    api: storyAddDomainApi({
      verifyLinkedDomain: () => Promise.reject(new Error("DNS TXT record was not found.")),
    }),
  },
  play: async ({ args }) => {
    await userEvent.click(await screen.findByRole("button", { name: "Verify and add" }));
    const alert = await screen.findByRole("alert");
    await expect(alert).toHaveTextContent("Couldn't add acme.com");
    await expect(alert).toHaveTextContent("DNS TXT record was not found.");
    await expect(args.onComplete).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Back" }));
    await expect(screen.getByRole("heading", { name: "Verify acme.com" })).toBeInTheDocument();
  },
};

export const NoMarketsSelected: Story = {
  args: {
    ...ResearchMarketsStep.args,
    initialSelectedMarketIds: [],
  },
  play: async ({ args }) => {
    await expect(await screen.findByText("Choose at least one market")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Verify and add" }));
    await expect(await screen.findByRole("alert")).toHaveTextContent(
      "Select at least one market to continue.",
    );
    await userEvent.click(screen.getByRole("checkbox", { name: /French/ }));
    await expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await expect(args.onComplete).not.toHaveBeenCalled();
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
    await expect(await screen.findByText("French (France)")).toBeInTheDocument();
    await userEvent.click(await screen.findByRole("button", { name: "Verify and add" }));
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
    await expect(await screen.findByText("Finding recommended markets…")).toBeInTheDocument();
    await expect(screen.getByRole("button", { name: "Continue" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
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
