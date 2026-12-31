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
import { PlusIcon } from "@phosphor-icons/react";
import { expect, fn } from "storybook/test";

import { ProjectsIcon } from "./app-icons";
import { Button } from "./button";
import { Rows } from "./layout/rows";
import {
  PlanFeatureNotice,
  PlanHistoryNotice,
  PlanLimitedAction,
  PlanLimitLine,
  PlanLimitMeter,
  PlanLimitSentence,
  PlanWayOutAction,
} from "./plan-limit";
import { askAdminFixture, changePlanFixture, planLimitFixture } from "./plan-limit.fixture";

const meta = {
  title: "UI/Plan Limit",
  component: PlanLimitedAction,
  tags: ["autodocs"],
  args: {
    planLimit: planLimitFixture({ used: 2 }),
    children: (
      <Button>
        <PlusIcon />
        Invite
      </Button>
    ),
  },
} satisfies Meta<typeof PlanLimitedAction>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByText("3 of 5 seats left")).toBeVisible();
    await expect(canvas.getByRole("meter")).toHaveAttribute("aria-valuetext", "2 of 5 used");
    await expect(canvas.getByRole("button", { name: "Invite" })).toBeVisible();
  },
};

/** Amber from 80% used. */
export const NearlyUsed: Story = {
  args: { planLimit: planLimitFixture() },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("1 of 5 seats left")).toBeVisible();
  },
};

/** The button goes, so that nobody fills in a form for nothing. */
export const NoneLeft: Story = {
  args: { planLimit: planLimitFixture({ used: 5 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No seats left on Starter")).toBeVisible();
    await expect(canvas.getByText("Growth has unlimited seats.")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change plan" })).toHaveAttribute(
      "href",
      "/org/acme/settings/billing#available-plans",
    );
    await expect(canvas.queryByRole("button", { name: "Invite" })).not.toBeInTheDocument();
  },
};

function AskingAnAdmin() {
  const [askedAt, setAskedAt] = useState<string | null>(null);
  return (
    <PlanLimitedAction
      planLimit={planLimitFixture(
        { used: 5 },
        askAdminFixture({ askedAt, onAsk: () => setAskedAt(new Date().toISOString()) }),
      )}
    >
      <Button>Invite</Button>
    </PlanLimitedAction>
  );
}

/** For people who can't change the plan. It then says who was asked, so nobody asks twice. */
export const AskAnAdmin: Story = {
  render: () => <AskingAnAdmin />,
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Ask an admin" }));
    await expect(await canvas.findByText("Mina Chen was just asked.")).toBeVisible();
    await expect(canvas.queryByRole("button")).not.toBeInTheDocument();
  },
};

export const AskedSeveralAdmins: Story = {
  args: {
    planLimit: planLimitFixture(
      { used: 5 },
      askAdminFixture({
        adminNames: ["Mina Chen", "Leo Park", "Ana Silva", "Tom Berg"],
        askedAt: new Date(Date.now() - 2 * 60_000).toISOString(),
      }),
    ),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/Mina Chen, Leo Park, and 2 other people were asked/),
    ).toBeVisible();
  },
};

export const AskingFailed: Story = {
  args: { planLimit: planLimitFixture({ used: 5 }, askAdminFixture({ failed: true })) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Couldn't ask an admin")).toBeVisible();
    await expect(canvas.getByRole("button", { name: "Ask an admin" })).toBeEnabled();
  },
};

/** After moving to a smaller plan. Nothing is taken away. */
export const MoreThanThePlanHas: Story = {
  args: { planLimit: planLimitFixture({ used: 7 }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("7 seats used, Starter has 5")).toBeVisible();
    await expect(canvas.getByText(/Remove 3 people or change the plan/)).toBeVisible();
  },
};

/** Not an error, so not red. */
export const NotInThePlan: Story = {
  args: {
    planLimit: planLimitFixture({
      kind: "integrations",
      used: 0,
      limit: 0,
      plan: "Free",
      nextPlan: { name: "Starter", limit: 2 },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("Integrations come with Starter")).toBeVisible();
    await expect(canvas.getByText("Your workspace is on Free.")).toBeVisible();
  },
};

/** Without a limit, or while billing doesn't answer, there is only the button. */
export const NoLimit: Story = {
  args: { planLimit: planLimitFixture({ limit: null }) },
  play: async ({ canvas, canvasElement }) => {
    await expect(canvas.getByRole("button", { name: "Invite" })).toBeVisible();
    await expect(canvasElement.querySelector('[data-slot="plan-limit"]')).toBeNull();
  },
};

export const EveryKind: Story = {
  render: () => (
    <Rows spacing="2u">
      <PlanLimitLine {...planLimitFixture({ kind: "automations", used: 8, limit: 20 })} />
      <PlanLimitLine {...planLimitFixture({ kind: "projects", used: 1, limit: 1, plan: "Free" })} />
      <PlanLimitLine
        {...planLimitFixture({
          kind: "integrations",
          used: 2,
          limit: 2,
          nextPlan: { name: "Growth", limit: 5 },
        })}
      />
      <PlanLimitLine
        {...planLimitFixture({
          kind: "guideline_checks",
          used: 21,
          limit: 20,
          resetsAt: Date.UTC(2027, 0, 4, 12),
        })}
      />
    </Rows>
  ),
};

/** Under a string that wasn't checked. Translating goes on. */
export const InALineOfText: Story = {
  render: () => (
    <PlanLimitSentence
      {...planLimitFixture({
        kind: "guideline_checks",
        used: 21,
        limit: 20,
        resetsAt: Date.UTC(2027, 0, 4, 12),
      })}
    />
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No guideline checks left this week")).toBeVisible();
    await expect(canvas.getByRole("link", { name: "Change plan" })).toBeVisible();
  },
};

/** In place of the box of a chat, on a plan without AI. */
export const MissingFeature: Story = {
  render: () => (
    <PlanFeatureNotice
      feature="queries-board"
      icon={<ProjectsIcon />}
      plan="Free"
      neededPlan="Starter"
      wayOut={changePlanFixture}
    />
  ),
};

/** At the end of a list of what people did, where the plan stops showing it. */
export const LimitedHistory: Story = {
  render: () => (
    <Rows spacing="2u">
      <PlanHistoryNotice days={7} wayOut={changePlanFixture} />
      <PlanHistoryNotice days={7} wayOut={askAdminFixture({ onAsk: fn() })} />
      <PlanHistoryNotice
        days={30}
        wayOut={askAdminFixture({ askedAt: new Date().toISOString() })}
      />
      <PlanHistoryNotice days={365} wayOut={null} />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(
      canvas.getAllByText("Your plan shows the last 7 days of activity")[0],
    ).toBeVisible();
    await expect(canvas.getByRole("link", { name: /Change plan/ })).toBeVisible();
  },
};

/** Where there is no line that says who was asked. */
export const ButtonAlone: Story = {
  render: () => (
    <Rows spacing="2u">
      <PlanWayOutAction wayOut={changePlanFixture} variant="outline" size="xs" />
      <PlanWayOutAction wayOut={askAdminFixture({ onAsk: fn() })} size="sm" />
      <PlanWayOutAction wayOut={askAdminFixture({ askedAt: new Date().toISOString() })} />
    </Rows>
  ),
};

/** All limits of a plan, on Billing. */
export const Meters: Story = {
  render: () => (
    <Rows spacing="1.5u">
      <PlanLimitMeter id="seats" label="Seats" used={4} limit={5} plan="Starter" />
      <PlanLimitMeter id="projects" label="Projects" used={12} limit={null} plan="Starter" />
      <PlanLimitMeter id="integrations" label="Integrations" used={2} limit={2} plan="Starter" />
      <PlanLimitMeter id="automations" label="Automations" used={0} limit={0} plan="Starter" />
      <PlanLimitMeter
        id="guideline_checks"
        label="Guideline checks"
        used={7}
        limit={20}
        plan="Starter"
      />
    </Rows>
  ),
  play: async ({ canvas }) => {
    await expect(canvas.getByText("1 of 5 left")).toBeVisible();
    await expect(canvas.getByText("Unlimited")).toBeVisible();
    await expect(canvas.getByText("None of 2 left")).toBeVisible();
    await expect(canvas.getByText("Not in Starter")).toBeVisible();
  },
};
