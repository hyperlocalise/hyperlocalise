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
import { useState } from "react";
import { expect, fn, screen, waitFor } from "storybook/test";

import type { UxAudit } from "./ux-audit";
import {
  storyFinishedAudit,
  storyLargeAudit,
  storyMarkets,
  storyRunningAudit,
} from "./ux-audit.fixture";
import { UxAuditView } from "./ux-audit-view";

const SUGGESTED = ["japan-ja", "germany-de", "france-fr", "brazil-pt"];
const STEP_MS = 2500;

const meta = {
  title: "Packages/UX audits/Checking markets",
  component: UxAuditView,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    audit: null,
    markets: storyMarkets,
    maxMarkets: 12,
    onSuggestMarkets: fn(async () => SUGGESTED),
    onStart: fn(async () => {}),
    onCancel: fn(async () => {}),
    onVerifySite: fn(),
  },
} satisfies Meta<typeof UxAuditView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody has audited anything yet. The markets fill in once the website is typed. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Website" }), "acme.example");
    await userEvent.tab();
    await expect(await canvas.findByRole("button", { name: "Remove Japan" })).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Check my site" }));
    await expect(args.onStart).toHaveBeenCalledWith({
      siteUrl: "https://acme.example/",
      marketIds: SUGGESTED,
    });
  },
};

/** A workspace that has linked a site doesn't type anything. */
export const LinkedSite: Story = {
  args: { initialSite: "acme.example", initialMarketIds: SUGGESTED },
};

/** What is missing shows under its field. */
export const NothingEntered: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Check my site" }));
    await expect(canvas.getByText("Enter a website, such as example.com.")).toBeVisible();
    await expect(canvas.getByText("Choose at least one market.")).toBeVisible();
    await expect(args.onStart).not.toHaveBeenCalled();
  },
};

export const StartFailed: Story = {
  args: {
    initialSite: "acme.example",
    initialMarketIds: SUGGESTED,
    onStart: fn(() => Promise.reject(new Error("A check of this website is running already."))),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Check my site" }));
    await expect(
      await canvas.findByText("A check of this website is running already."),
    ).toBeVisible();
  },
};

/** The markets are checked beside each other, and each shows the last page it opened. */
export const Checking: Story = {
  args: { audit: storyRunningAudit },
};

/** The first results name one problem to start with. */
export const FirstResults: Story = {
  args: { audit: storyFinishedAudit },
};

/** Opens the problem to fix first. */
export const OneProblem: Story = {
  tags: ["!autodocs"],
  args: { audit: storyFinishedAudit },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "See the problem" }));
    await waitFor(() =>
      expect(screen.getByRole("dialog", { name: "Prices show in US dollars" })).toBeVisible(),
    );
  },
};

export const AllProblems: Story = {
  tags: ["!autodocs"],
  args: { audit: storyFinishedAudit },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "See all 5 problems" }));
    await expect(canvas.getByRole("heading", { name: "All problems" })).toBeVisible();
  },
};

export const TwelveMarkets: Story = {
  args: { audit: storyLargeAudit },
};

/** Nothing was checked, so nothing says that a market works well. */
export const Blocked: Story = {
  args: {
    audit: {
      ...storyFinishedAudit,
      status: "failed",
      markets: storyFinishedAudit.markets.map((run) => ({
        ...run,
        status: { code: "not_finished", reason: "blocked" },
        latestCapture: null,
        findings: [],
        pageUrls: [],
      })),
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByText("Works well")).not.toBeInTheDocument();
  },
};

/** For people who may not run a check. */
export const ReadOnly: Story = {
  args: { audit: storyFinishedAudit, onStart: undefined, onCancel: undefined },
};

/** All three screens, one after the other, with sample data. Press the button to go on. */
export const WholeWay: Story = {
  tags: ["!autodocs"],
  args: { initialSite: "acme.example", initialMarketIds: SUGGESTED },
  render: function WholeWayStory(args) {
    const [audit, setAudit] = useState<UxAudit | null>(null);
    return (
      <UxAuditView
        {...args}
        audit={audit}
        onStart={async () => {
          setAudit(storyRunningAudit);
          setTimeout(
            () => setAudit((now) => (now?.status === "running" ? storyFinishedAudit : now)),
            STEP_MS,
          );
        }}
        onCancel={async () => setAudit(null)}
      />
    );
  },
};
