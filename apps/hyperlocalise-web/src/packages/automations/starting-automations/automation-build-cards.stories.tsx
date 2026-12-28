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
import { FlowArrowIcon } from "@phosphor-icons/react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";

import { PlanFeatureNotice } from "@/components/ui/plan-limit";
import { FailureNotice } from "@/components/ui/failure-notice";
import { renderStoryAutomationLink } from "@/packages/automations/tracking-automations/tracked-automations.fixture";

import { AutomationBuildCards } from "./automation-build-cards";

const meta = {
  title: "Packages/Automations/Starting automations/Build cards",
  component: AutomationBuildCards,
  tags: ["autodocs"],
  args: {
    agentHref: "#new",
    renderLink: renderStoryAutomationLink,
    workflowAccess: "available",
    planNotice: (
      <PlanFeatureNotice
        feature="automation_workflow"
        icon={<FlowArrowIcon />}
        plan="Starter"
        neededPlan="Growth"
        wayOut={{ can: "change", href: "/org/acme/settings/billing" }}
      />
    ),
    onCreateWorkflow: () => {},
  },
} satisfies Meta<typeof AutomationBuildCards>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const Creating: Story = { args: { creatingWorkflow: true } };

/** On a plan without workflows. */
export const NeedsUpgrade: Story = { args: { workflowAccess: "upgrade" } };

/** For a role that can't create workflows. */
export const Restricted: Story = { args: { workflowAccess: "restricted" } };

/** The reason shows under the card. */
export const NotCreated: Story = {
  args: {
    createFailure: (
      <FailureNotice
        title="Couldn't create a workflow"
        reason="This workspace already has 50 workflows. Delete one, then try again."
        onDismiss={() => {}}
      />
    ),
  },
};
