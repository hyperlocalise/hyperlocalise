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
import { expect, fn, screen, userEvent, waitFor } from "storybook/test";

import { createReportsSettings } from "@/packages/reports/filtering-reports/report-settings.fixture";
import { DEFAULT_REPORTS_STATE } from "@/packages/reports/filtering-reports/reports-url-state";
import { failedReport, loadedReport } from "@/packages/reports/showing-figures/report-read.fixture";

import { ReportEmailsDialog } from "./report-emails-dialog";
import { reportsEmails } from "./report-emails.fixture";

const meta = {
  title: "Packages/Reports/Emailing reports/Report Emails Dialog",
  component: ReportEmailsDialog,
  tags: ["autodocs"],
  parameters: { layout: "padded" },
  args: {
    emails: loadedReport(reportsEmails),
    report: "costs",
    state: DEFAULT_REPORTS_STATE,
    projects: createReportsSettings().projects,
    renderReportLink: (_state, name) => <a href="#report">{name}</a>,
    onSave: (schedule) =>
      Promise.resolve({
        ...schedule,
        id: "email_new",
        nextRunAt: "2026-10-26T08:00:00Z",
        lastError: null,
      }),
    onStop: (_id, onStopped) => Promise.resolve().then(onStopped),
    onScheduled: () => undefined,
    onClose: () => undefined,
  },
} satisfies Meta<typeof ReportEmailsDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Schedules this report, above the ones the person already gets. */
export const Default: Story = {};

/** The person gets no reports yet. */
export const NoneYet: Story = { args: { emails: loadedReport([]) } };

/** A failed save keeps what was chosen. */
export const NotSaved: Story = {
  args: {
    onSave: fn(async () => {
      throw new Error("The connection was lost.");
    }),
  },
  play: async () => {
    await userEvent.click(await screen.findByRole("combobox", { name: "How often" }));
    await userEvent.click(await screen.findByRole("option", { name: /Every week/ }));
    await userEvent.click(screen.getByRole("button", { name: "Save schedule" }));
    await waitFor(() => expect(screen.getByText("The connection was lost.")).toBeVisible());
    await expect(screen.getByRole("combobox", { name: "Day" })).toHaveTextContent("Monday");
  },
};

/** The scheduled reports couldn't load. */
export const LoadFailed: Story = { args: { emails: failedReport } };
