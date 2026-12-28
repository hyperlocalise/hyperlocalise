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
import { expect, fn } from "storybook/test";

import { Button } from "@/components/ui/button";

import { SearchConsole } from "./search-console";
import type { SearchPerformance } from "./search-performance";

const performance: SearchPerformance = {
  status: "ready",
  siteUrl: "sc-domain:acme.com",
  totals: { clicks: 421, impressions: 9450, ctr: 0.0446, position: 11.4 },
  series: [
    { date: "2026-08-17", clicks: 84, impressions: 2100, ctr: 0.04, position: 12.4 },
    { date: "2026-08-24", clicks: 97, impressions: 2280, ctr: 0.0425, position: 11.8 },
    { date: "2026-08-31", clicks: 112, impressions: 2460, ctr: 0.0455, position: 11.1 },
    { date: "2026-09-07", clicks: 128, impressions: 2610, ctr: 0.049, position: 10.4 },
  ],
  queries: [
    { query: "traduction automatique", clicks: 86, impressions: 1900, ctr: 0.045, position: 18.2 },
    { query: "logiciel de traduction", clicks: 64, impressions: 980, ctr: 0.065, position: 8.1 },
  ],
  pages: [
    { page: "https://acme.com/fr", clicks: 148, impressions: 3200, ctr: 0.046, position: 9.4 },
  ],
};

const meta = {
  title: "Packages/Domains/Following search/Search Console",
  component: SearchConsole,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    domainKey: "acme.com",
    performance,
    dateRange: "last_28_days",
    onDateRangeChange: fn(),
    connectAction: <Button size="sm">Connect Google Search Console</Button>,
    manageLink: <a href="#integrations">Manage</a>,
    onInspect: fn(async () => ({
      indexStatusResult: { verdict: "PASS", coverageState: "Submitted and indexed" },
      inspectionResultLink: "https://search.google.com/search-console",
    })),
  },
} satisfies Meta<typeof SearchConsole>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Asks Google about one page, and shows the answer below. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByLabelText("Page URL"), "https://acme.com/fr");
    await userEvent.click(canvas.getByRole("button", { name: "Inspect" }));
    await expect(args.onInspect).toHaveBeenCalledWith("https://acme.com/fr");
    await expect(await canvas.findByText("PASS")).toBeInTheDocument();
  },
};

/** A preview domain has sample figures and no connection. */
export const Sample: Story = {
  args: {
    performance: { ...performance, status: "sample" },
    manageLink: undefined,
    onInspect: undefined,
  },
};

export const Disconnected: Story = {
  args: { performance: { ...performance, status: "disconnected" } },
};

/** Google asks people to sign in again now and then. */
export const NeedsSignIn: Story = {
  args: { performance: { ...performance, status: "needs_reauthorization" } },
};

/** The Google account can't see this domain. */
export const DomainMissing: Story = {
  args: { performance: { ...performance, status: "no_property" } },
};
