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
import { expect, fn, screen } from "storybook/test";

import type { UxAudit } from "./ux-audit";
import {
  storyBlockedAudit,
  storyFinishedAudit,
  storyLargeAudit,
  storyLaterAudit,
  storyMarkets,
  storyPartlyFinishedAudit,
  storyRunningAudit,
  storySuggestedIds,
} from "./ux-audit.fixture";
import { UxAuditView } from "./ux-audit-view";

const STEP_MS = 2500;

const meta = {
  title: "Packages/UX audits/Checking markets",
  component: UxAuditView,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    audit: null,
    markets: storyMarkets,
    maxMarkets: 16,
    maxPages: 100,
    onCheckVerified: fn(async () => true),
    offersSchedule: true,
    onSuggestMarkets: fn(async () => storySuggestedIds),
    onStart: fn(async () => {}),
    onCancel: fn(async () => {}),
    onRetryMarket: fn(async () => {}),
    onShowHowToAllow: fn(),
    onCreateIssue: fn(),
    onDismiss: fn(async () => {}),
    onRestore: fn(async () => {}),
    onRepeatChange: fn(async () => {}),
    onCheckAgain: fn(async () => {}),
    onAddNumbers: fn(),
    technicalChecks: {
      passed: 4,
      toFix: 5,
      biggest: "changing language sends people to the home page.",
      onOpen: fn(),
    },
  },
} satisfies Meta<typeof UxAuditView>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Nobody has audited anything yet. The markets fill in once the website is typed. */
export const Default: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.type(canvas.getByRole("textbox", { name: "Website" }), "tandemnotes.example");
    await userEvent.tab();
    await expect(await canvas.findByRole("button", { name: "Remove Japan" })).toBeVisible();
    await userEvent.click(
      await canvas.findByRole("switch", { name: "Check checkout, as a guest" }),
    );
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(args.onStart).toHaveBeenCalledWith({
      siteUrl: "https://tandemnotes.example/",
      marketIds: storySuggestedIds,
      includesCheckout: true,
      repeatsWeekly: true,
    });
  },
};

/** A workspace that has linked a site doesn't type anything. */
export const LinkedSite: Story = {
  args: { initialSite: "tandemnotes.example", initialMarketIds: storySuggestedIds },
};

/** The markets that fit the website come first, and the list stays open to tick several. */
export const ChoosingMarkets: Story = {
  tags: ["!autodocs"],
  args: LinkedSite.args,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add a market" }));
    await expect(await screen.findByRole("option", { name: /Japan/ })).toBeChecked();
    await userEvent.click(screen.getByRole("option", { name: /Canada/ }));
    await expect(screen.getByRole("option", { name: /Canada/ })).toBeChecked();
  },
};

/** What is missing shows under its field. */
export const NothingEntered: Story = {
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(canvas.getByText("Enter a website, such as example.com.")).toBeVisible();
    await expect(canvas.getByText("Choose at least one market.")).toBeVisible();
    await expect(args.onStart).not.toHaveBeenCalled();
  },
};

export const StartFailed: Story = {
  args: {
    ...LinkedSite.args,
    onStart: fn(() => Promise.reject(new Error("An audit of this website is running already."))),
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(
      await canvas.findByText("An audit of this website is running already."),
    ).toBeVisible();
  },
};

/** Each market on one line, with the page and the device that is checked now. */
export const Running: Story = {
  args: { audit: storyRunningAudit },
};

/** What needs a person comes first. The report opens from here. */
export const PartlyFinished: Story = {
  args: { audit: storyPartlyFinishedAudit },
};

/** Nothing was checked, so there is no report. */
export const Blocked: Story = {
  args: { audit: storyBlockedAudit },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("button", { name: "See report" })).not.toBeInTheDocument();
  },
};

/** The score of each market, the biggest problem, and the ones to fix after it. */
export const FirstReport: Story = {
  args: { audit: storyFinishedAudit },
};

/** Markets that could not be checked get no score, and the report says so. */
export const ReportWithoutSomeScores: Story = {
  tags: ["!autodocs"],
  args: { audit: storyPartlyFinishedAudit },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "See report" }));
    await expect(canvas.getByText("2 markets without a score")).toBeVisible();
  },
};

export const Problems: Story = {
  tags: ["!autodocs"],
  args: { audit: storyFinishedAudit },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Problems" }));
    await expect(await canvas.findByRole("table", { name: "Problems" })).toBeVisible();
  },
};

/** A problem beside the same page in a market where it works. */
export const OneProblem: Story = {
  tags: ["!autodocs"],
  args: { audit: storyFinishedAudit },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(
      canvas.getByRole("button", { name: "See fix: Prices show in US dollars" }),
    );
    await expect(
      await canvas.findByRole("heading", { name: "Prices show in US dollars" }),
    ).toBeVisible();
  },
};

/** A later audit says what is fixed or new, and how each score moved. */
export const LaterReport: Story = {
  args: { audit: storyLaterAudit, onAddNumbers: undefined, technicalChecks: undefined },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText(/Checkout is new in this audit/)).toBeVisible();
    await expect(canvas.getByText("Checkout not finished in Vietnam")).toBeVisible();
    await userEvent.click(canvas.getByRole("combobox", { name: "Repeat" }));
    await userEvent.click(await screen.findByRole("option", { name: "Doesn't repeat" }));
    await expect(args.onRepeatChange).toHaveBeenCalledWith(false);
  },
};

/** What people decided not to fix stays apart, and can come back. */
export const DismissedProblem: Story = {
  tags: ["!autodocs"],
  args: { audit: storyLaterAudit },
  play: async ({ args, canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("tab", { name: "Problems" }));
    await expect(canvas.queryByText("Prices don’t say if tax is included")).toBeNull();
    await userEvent.click(canvas.getByRole("combobox", { name: "Status" }));
    await userEvent.click(await screen.findByRole("option", { name: "Dismissed" }));
    await userEvent.click(
      await canvas.findByRole("button", { name: "Prices don’t say if tax is included" }),
    );
    await userEvent.click(await canvas.findByRole("button", { name: "Restore" }));
    await expect(args.onRestore).toHaveBeenCalledWith("germany-tax");
  },
};

/** The report offers the checkout, and the next audit starts with it switched on. */
export const AddingCheckout: Story = {
  tags: ["!autodocs"],
  args: { audit: storyFinishedAudit, ...LinkedSite.args },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Add checkout" }));
    await expect(
      await canvas.findByRole("switch", { name: "Check checkout, as a guest" }),
    ).toBeChecked();
  },
};

/** The most markets that one audit can have. */
export const SixteenMarkets: Story = {
  args: { audit: storyLargeAudit },
};

/** For people who may only read, and before the app can do more with a problem. */
export const ReadOnly: Story = {
  args: {
    audit: storyFinishedAudit,
    onStart: undefined,
    onCancel: undefined,
    onCreateIssue: undefined,
    onDismiss: undefined,
    onCheckAgain: undefined,
    onRestore: undefined,
    onRepeatChange: undefined,
    onAddNumbers: undefined,
    technicalChecks: undefined,
  },
};

/** From the start to the report, with sample data. Press the button to go on. */
export const WholeWay: Story = {
  tags: ["!autodocs"],
  args: LinkedSite.args,
  render: function WholeWayStory(args) {
    const [audit, setAudit] = useState<UxAudit | null>(null);
    return (
      <UxAuditView
        {...args}
        audit={audit}
        onStart={async () => {
          setAudit(storyRunningAudit);
          setTimeout(
            () =>
              setAudit((now) =>
                now?.status === "running" ? { ...storyFinishedAudit, id: "audit-done" } : now,
              ),
            STEP_MS,
          );
        }}
        onCancel={async () => setAudit(null)}
      />
    );
  },
};
