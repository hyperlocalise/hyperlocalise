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
import { expect } from "storybook/test";

import type { AutomationRun } from "./automation-run";
import { RunDetails, RunHistoryTable } from "./run-history";
import { runsFixture } from "./runs.fixture";

const markdownReportRun: AutomationRun = {
  ...runsFixture[0]!,
  id: "run_markdown",
  triggerSource: "manual",
  outputSummary: {
    orchestratorEnqueuedAt: "2026-06-07T12:03:00.000Z",
    summary: [
      "## Repository Overview",
      "`acme/website` holds the **interface** translation catalogs at the repository root and in `v2/`.",
      "",
      "## Translation Review Results",
      "No translation catalog changes were found in the last 24 hours.",
      "",
      "### P0 — Critical",
      "- None.",
      "",
      "### P1 — High",
      "- None.",
    ].join("\n"),
  },
};

const stepDigestRun: AutomationRun = {
  ...runsFixture[0]!,
  id: "run_step_digest",
  triggerSource: "manual",
  outputSummary: {
    orchestratorEnqueuedAt: "2026-06-07T12:03:00.000Z",
    orchestratorStepResults: {
      use_gitlab_repository: {
        branch: "master",
        digest: [
          "# Repository Digest: `acme/website`",
          "",
          "## What this repository does",
          "Interface translations as JSON catalogs, at the root and under `v2/`.",
          "",
          "## Translation Review Results",
          "",
          "### P0 — Critical",
          "- No findings.",
          "",
          "### P2 — Low",
          '- **`dialog.result.test`** — Added as `"Dialog Result Test"` in `v2/lang-en.json:371`.',
        ].join("\n"),
        repositoryFullName: "acme/website",
      },
    },
  },
};

const meta = {
  title: "Packages/Automations/Following runs/Run history",
  component: RunHistoryTable,
  tags: ["autodocs"],
  args: {
    runs: [markdownReportRun, ...runsFixture],
  },
} satisfies Meta<typeof RunHistoryTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {
  play: async ({ canvas }) => {
    // The collapsed row reads as plain text, without markdown syntax.
    await expect(
      canvas.getByText(/^Repository Overview acme\/website holds the interface/),
    ).toBeInTheDocument();
    await expect(canvas.queryByText(/## Repository Overview/)).not.toBeInTheDocument();
  },
};

export const MarkdownReportExpanded: Story = {
  play: async ({ canvas, userEvent }) => {
    const [markdownRow] = canvas.getAllByRole("button", { name: /^Run details/ });
    await userEvent.click(markdownRow!);

    await expect(await canvas.findByLabelText("Run report")).toBeInTheDocument();
    await expect(
      await canvas.findByRole("heading", { name: "Repository Overview" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "P0 — Critical" })).toBeInTheDocument();
    // The report is not listed again among the run's fields.
    await expect(canvas.queryByText("Summary", { selector: "dt" })).not.toBeInTheDocument();
    await expect(canvas.getByText("Orchestrator enqueued at")).toBeInTheDocument();
  },
};

export const StepDigestExpanded: Story = {
  args: { runs: [stepDigestRun] },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Run details/ }));

    await expect(
      await canvas.findByRole("heading", { name: "Repository Digest: acme/website" }),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("heading", { name: "P2 — Low" })).toBeInTheDocument();
    await expect(canvas.queryByText(/### P2/)).not.toBeInTheDocument();
    await expect(canvas.getByText("master")).toBeInTheDocument();
  },
};

/** The same details on their own, for a page that shows one run. */
export const DetailsOfOneRun: Story = {
  render: () => <RunDetails run={markdownReportRun} />,
};

/** Before the first run. */
export const NoRuns: Story = { args: { runs: [] } };
