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
import { expect, fn, userEvent } from "storybook/test";

import {
  qaFailedReport,
  qaGuidelineHaltedReport,
  qaPartialReport,
  qaRunningReport,
  qaWebsiteReport,
} from "./qa-reports.fixture";
import { QaNotice, QaRunStatus } from "./qa-run-status";

const meta = {
  title: "Packages/QA/Following scans/QA Run Status",
  component: QaRunStatus,
  tags: ["autodocs"],
  args: {
    onRetry: fn(),
  },
} satisfies Meta<typeof QaRunStatus>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The project was never checked. */
export const NotScanned: Story = {
  args: {
    report: undefined,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Not checked yet. Run a scan to review translation quality."),
    ).toBeInTheDocument();
  },
};

/** A scan is going on. */
export const Running: Story = {
  args: {
    report: qaRunningReport,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText("Checking translations… Results will refresh when the scan finishes."),
    ).toBeInTheDocument();
  },
};

/** The last scan didn't finish. */
export const Failed: Story = {
  args: {
    report: qaFailedReport,
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("heading", { name: "QA scan failed" })).toBeInTheDocument();
    await expect(
      canvas.getByText("The scan stopped while checking translations."),
    ).toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Retry scan" })).toBeInTheDocument();
    await userEvent.click(canvas.getByText("Technical details"));
    await expect(canvas.getByText("qa_scan_processing_failed")).toBeInTheDocument();
    await expect(canvas.getByText("run_release")).toBeInTheDocument();
    await expect(canvas.queryByText("private source text must not appear in the UI")).toBeNull();
  },
};

/** A complete scan needs no message: the page's cards and scan picker hold its results. */
export const Succeeded: Story = {
  args: {
    report: qaWebsiteReport,
  },
  play: async ({ canvas }) => {
    await expect(canvas.queryByRole("status")).not.toBeInTheDocument();
  },
};

/** The guideline check stopped early. */
export const GuidelineHalted: Story = {
  args: {
    report: qaGuidelineHaltedReport,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "Guideline checks stopped before every translation was reviewed. Findings from this scan are incomplete, and older guideline findings stay open.",
      ),
    ).toBeInTheDocument();
  },
};

/** AI credit ran out, or AI was switched off, before the grammar check was done. */
export const GrammarIncomplete: Story = {
  args: {
    report: {
      ...qaWebsiteReport,
      summary: { ...qaWebsiteReport.summary, grammarIncomplete: true },
    },
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "The grammar check did not reach every string. Older grammar findings stay open.",
      ),
    ).toBeInTheDocument();
  },
};

/** Some checks don't support a language. */
export const SkippedAndLegacy: Story = {
  args: {
    report: qaPartialReport,
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(
        "Some checks were unavailable: de-DE: Spelling. A clean result does not cover these checks.",
      ),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(
        "This older scan used a limited set of checks. Run a new scan for full coverage.",
      ),
    ).toBeInTheDocument();
  },
};

/** One line about a scan. */
export const Notice: Story = {
  render: () => <QaNotice intent="warning" message="Some strings were not checked." />,
};
