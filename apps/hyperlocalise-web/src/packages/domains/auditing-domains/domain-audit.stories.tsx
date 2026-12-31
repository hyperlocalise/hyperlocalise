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

import { AuditFindings } from "./audit-findings";
import {
  storyAuditDetail,
  storyFinishedRun,
  storyFirstRun,
  storyRunningRun,
} from "./auditing-domains.fixture";
import { DomainAudit } from "./domain-audit";
import { ALL_AUDIT_FINDINGS } from "./domain-audit-run";

const meta = {
  title: "Packages/Domains/Auditing domains/Domain audit",
  component: DomainAudit,
  tags: ["autodocs"],
  parameters: { pageText: { disable: true } },
  args: {
    runs: [storyFinishedRun, storyFirstRun],
    defaultPageLimit: 100,
    onRun: fn(async () => {}),
    onCancel: fn(async () => {}),
    renderFindings: (run) => (
      <AuditFindings
        detail={storyAuditDetail}
        comparesRuns={run.previousRunId !== null}
        filter={ALL_AUDIT_FINDINGS}
        onShowMore={() => {}}
        onFilterChange={() => {}}
      />
    ),
  },
} satisfies Meta<typeof DomainAudit>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The last result, with the runs before it. */
export const Default: Story = {};

/** The last result stays while a new run goes on. */
export const Running: Story = {
  args: { runs: [storyRunningRun, storyFinishedRun] },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByRole("button", { name: "Run deep audit" })).toBeDisabled();
    await userEvent.click(canvas.getByRole("button", { name: /^Cancel/ }));
    await expect(args.onCancel).toHaveBeenCalledWith("run-3");
  },
};

export const LastRunFailed: Story = {
  args: {
    runs: [
      {
        ...storyRunningRun,
        status: "failed",
        errorMessage: "The website blocked our crawler.",
      },
      storyFinishedRun,
    ],
  },
};

/** The reason shows above the results. */
export const StartFailed: Story = {
  args: { onRun: fn(() => Promise.reject(new Error("You can run one audit a day."))) },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: "Run deep audit" }));
    await expect(await canvas.findByText("You can run one audit a day.")).toBeInTheDocument();
  },
};

export const NeverAudited: Story = { args: { runs: [] } };

/** For people who may not run an audit. */
export const ReadOnly: Story = { args: { onRun: undefined, onCancel: undefined } };
