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
import { delay, http, HttpResponse } from "msw";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, screen, waitFor } from "storybook/test";

import { AddDomainDialog } from "./add-domain-dialog";

const domain = {
  id: "ld_acme",
  organizationId: "org_acme",
  domainKey: "acme.com",
  domainSlug: "acme-com",
  sourceUrl: "https://acme.com",
  marketIds: [],
  status: "pending_verification" as const,
  preferredMethod: null,
  verifiedMethod: null,
  verifiedAt: null,
  localisationAuditId: null,
  projectId: null,
  createdAt: "2026-09-16T00:00:00.000Z",
  updatedAt: "2026-09-16T00:00:00.000Z",
  challenges: {
    token: "hyperlocalise-site-verification=acme",
    dnsTxt: { host: "_hyperlocalise-verify", value: "hyperlocalise-site-verification=acme" },
    htmlFile: {
      path: "/.well-known/hyperlocalise-verification.txt",
      url: "https://acme.com/.well-known/hyperlocalise-verification.txt",
      body: "hyperlocalise-site-verification=acme",
    },
    metaTag: {
      html: '<meta name="hyperlocalise-site-verification" content="hyperlocalise-site-verification=acme" />',
    },
  },
  auditScore: null,
};

const handlers = [
  http.post("*/v1/orgs/:organizationSlug/domains/linked-domains", () =>
    HttpResponse.json({ linkedDomain: domain }, { status: 201 }),
  ),
  http.post("*/v1/orgs/:organizationSlug/domains/linked-domains/:linkedDomainId/verify", () =>
    HttpResponse.json({
      linkedDomain: {
        ...domain,
        status: "verified",
        verifiedMethod: "dns_txt",
        projectId: "project_acme",
      },
    }),
  ),
  http.post(
    "*/v1/orgs/:organizationSlug/domains/linked-domains/:linkedDomainId/market-recommendations",
    () =>
      HttpResponse.json({
        marketRecommendations: {
          candidates: [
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
          recommended: [
            {
              marketId: "france-fr",
              organicCount: 1200,
              organicEtv: 860,
              top10Count: 14,
              hasOrganicVisibility: true,
            },
          ],
        },
      }),
  ),
  http.patch("*/v1/orgs/:organizationSlug/domains/linked-domains/:linkedDomainId/markets", () =>
    HttpResponse.json({
      linkedDomain: {
        ...domain,
        status: "verified",
        marketIds: ["france-fr"],
        verifiedMethod: "dns_txt",
        projectId: "project_acme",
      },
    }),
  ),
  http.patch("*/v1/orgs/:organizationSlug/domains/linked-domains/:linkedDomainId/project", () =>
    HttpResponse.json({
      linkedDomain: { ...domain, status: "verified", projectId: "project_acme" },
    }),
  ),
];

const meta = {
  title: "App/Domains/Add a domain Dialog",
  component: AddDomainDialog,
  parameters: { layout: "centered", msw: { handlers } },
  args: {
    open: true,
    organizationSlug: "acme",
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
      expect(args.onComplete).toHaveBeenCalledWith(
        expect.objectContaining({ status: "verified", projectId: "project_acme" }),
      ),
    );
    await expect(args.onOpenChange).toHaveBeenCalledWith(false);
  },
};

export const MarketResearchLoading: Story = {
  parameters: {
    msw: {
      handlers: [
        ...handlers.slice(0, 2),
        http.post(
          "*/v1/orgs/:organizationSlug/domains/linked-domains/:linkedDomainId/market-recommendations",
          async () => {
            await delay("infinite");
            return HttpResponse.json({});
          },
        ),
        handlers[3],
      ],
    },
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
  parameters: {
    msw: {
      handlers: [
        ...handlers.slice(0, 2),
        http.post(
          "*/v1/orgs/:organizationSlug/domains/linked-domains/:linkedDomainId/market-recommendations",
          () =>
            HttpResponse.json(
              { message: "Market research is temporarily unavailable." },
              { status: 503 },
            ),
        ),
        handlers[3],
      ],
    },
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
  args: { existingDomains: [{ ...domain, status: "verified" } as never] },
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
  parameters: {
    msw: {
      handlers: [
        http.post("*/v1/orgs/:organizationSlug/domains/linked-domains", () =>
          HttpResponse.json(
            { error: "domain_already_claimed", message: "This domain is already claimed." },
            { status: 409 },
          ),
        ),
      ],
    },
  },
  play: async () => {
    await userEvent.type(await screen.findByRole("textbox", { name: "Domain" }), "acme.com");
    await userEvent.click(await screen.findByRole("button", { name: "Continue" }));
    await expect(await screen.findAllByText("This domain is already claimed.")).not.toHaveLength(0);
  },
};
