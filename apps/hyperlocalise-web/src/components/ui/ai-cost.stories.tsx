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
import { expect, fn, screen, waitFor } from "storybook/test";

import { AiCostLine, aiCostHint, NoAiCredit, type AiCreditBefore } from "./ai-cost";
import { sampleAiCost } from "./ai-cost.fixture";
import { Button } from "./button";
import { Estimate, NumberSource } from "./estimate";
import { Row } from "./layout/row";
import { askAdminFixture } from "./plan-limit.fixture";
import { Tooltip, TooltipContent, TooltipTrigger } from "./tooltip";
import { Text } from "./typography";

const RENEWS = Date.UTC(2027, 0, 1, 12);
const PLANS = "/org/acme/settings/billing/plans";
const credit = (change: Partial<AiCreditBefore> = {}): AiCreditBefore => ({
  level: "left",
  enough: true,
  leftUsd: 14.3,
  grantedUsd: 50,
  resetAt: RENEWS,
  wayOut: { can: "change", href: PLANS },
  ...change,
});

const meta = {
  title: "UI/AI Cost",
  component: AiCostLine,
  tags: ["autodocs"],
  args: { cost: { state: "ready", costUsd: 1.86, credit: credit() } },
  decorators: [
    (Story) => (
      <Text tagName="div" size="small" tone="subtle">
        <Story />
      </Text>
    ),
  ],
} satisfies Meta<typeof AiCostLine>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("img", { name: "about $1.86" })).toBeVisible();
    await expect(canvas.getByText(/\$14\.30 AI credit left/)).toBeVisible();
    await expect(canvas.getByRole("meter", { name: "AI credit" })).toHaveAttribute(
      "aria-valuetext",
      "$37.56 of $50.00 used after this",
    );
  },
};

/** The cost opens to what it is made of and where it comes from. */
export const WithDetails: Story = {
  args: {
    cost: {
      state: "ready",
      costUsd: 1.86,
      credit: credit(),
      details: (
        <>
          <Text size="small">
            Left after this:{" "}
            <Estimate
              value={12.44}
              precision="exact"
              format={{ style: "currency", currency: "USD" }}
            />
          </Text>
          <NumberSource kind="estimated">Estimated from your last jobs</NumberSource>
        </>
      ),
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "about $1.86" }));
    await waitFor(() => expect(screen.getByText("Estimated from your last jobs")).toBeVisible());
  },
};

/** The work can still start. A dialog adds a warning that says what happens then. */
export const MoreThanIsLeft: Story = {
  args: { cost: { state: "ready", costUsd: 18.4, credit: credit({ enough: false }) } },
};

/** People who can change the plan get a button for it from the dialog. */
export const NoneLeft: Story = {
  args: {
    cost: {
      state: "ready",
      costUsd: 1.86,
      credit: credit({ level: "none", enough: false, leftUsd: 0 }),
    },
  },
};

export const NoneLeftForOthers: Story = {
  args: {
    cost: {
      state: "ready",
      credit: {
        level: "none",
        enough: false,
        resetAt: RENEWS,
        wayOut: askAdminFixture({ askedAt: new Date().toISOString() }),
      },
    },
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Mina Chen was just asked.")).toBeVisible();
  },
};

/** People who can't see billing get no amounts, only whether the credit is enough. */
export const WithoutAmounts: Story = {
  args: { cost: { state: "ready", credit: { level: "left", enough: true } } },
};

/** A cost that isn't known is never shown as $0.00. */
export const CostNotKnown: Story = {
  args: { cost: { state: "ready", costUsd: null, credit: credit({ enough: null }) } },
};

export const Unlimited: Story = {
  args: {
    cost: { state: "ready", costUsd: 1.86, credit: { level: "unlimited", enough: true } },
  },
};

/** Work on the workspace's own key uses no AI credit. */
export const OwnKey: Story = { args: { cost: { state: "own_key", providers: ["OpenAI"] } } };

export const Estimating: Story = { args: { cost: { state: "loading" } } };

export const EstimateFailed: Story = {
  args: { cost: { state: "failed", onRetry: fn() } },
};

/** One line, for a `SelectionBar` whose button starts the work straight away. */
export const WithoutBar: Story = {
  args: { bar: false },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("meter")).toBeNull();
  },
};

/** A small action, such as one suggestion, has its cost in the tooltip. */
export const SmallAction: Story = {
  render: () => (
    <Tooltip defaultOpen>
      <TooltipTrigger render={<Button variant="outline" size="sm" />}>Suggest</TooltipTrigger>
      <TooltipContent>{aiCostHint(sampleAiCost(0.004))}</TooltipContent>
    </Tooltip>
  ),
  play: async () => {
    await waitFor(() =>
      expect(screen.getByRole("tooltip")).toHaveTextContent("Uses under $0.01 of AI credit"),
    );
  },
};

/** Once no credit is left, the reason stands beside the button. */
export const SmallActionOutOfCredit: Story = {
  render: () => (
    <Row spacing="1u" alignY="center" wrap="wrap">
      <Button variant="outline" size="sm" disabled>
        Suggest
      </Button>
      <NoAiCredit cost={sampleAiCost(0.004, 0)} />
    </Row>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText(/No AI credit left until Jan 1(, 2027)?\./)).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change plan" })).toBeVisible();
  },
};
