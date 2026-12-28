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
import { useEffect, useRef, useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { render } from "@react-email/render";
import { expect, waitFor, within } from "storybook/test";

import {
  createReportsWordCounts,
  reportsActivity,
  reportsCosts,
} from "@/packages/reports/reading-reports/reports.fixture";
import { reportsBudgets } from "@/packages/reports/pricing-work/pricing-work.fixture";
import type { InternalReport } from "@/lib/go-svc/go-svc-reports-api";
import { reportEmailContent } from "@/lib/reporting/report-email-content";

import { ReportEmail, type ReportEmailProps } from "./report-email";

/** The email in an iframe, so the app's own CSS cannot restyle it. */
function EmailHtmlPreview({ html }: { html: string }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(800);

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    const resize = () => setHeight((iframe.contentDocument?.body?.scrollHeight ?? 776) + 24);
    iframe.addEventListener("load", resize);
    resize();
    return () => iframe.removeEventListener("load", resize);
  }, [html]);

  return (
    <iframe
      ref={iframeRef}
      title="Report email preview"
      srcDoc={html}
      style={{ display: "block", width: "100%", height, border: 0, backgroundColor: "#F7F7F7" }}
    />
  );
}

async function emailCanvas(canvasElement: HTMLElement) {
  const iframe = canvasElement.querySelector("iframe")!;
  await waitFor(async () =>
    expect(iframe.contentDocument?.body?.innerHTML.length ?? 0).toBeGreaterThan(0),
  );
  return within(iframe.contentDocument!.body);
}

const content = (report: Parameters<typeof reportEmailContent>[0], body: object) =>
  reportEmailContent(report, body as InternalReport);

const meta = {
  title: "Emails/Report",
  parameters: { layout: "fullscreen", themes: { themeOverride: "light" } },
  args: {
    title: "Activity",
    workspaceName: "Acme",
    dates: "12 Oct 2026 to 18 Oct 2026",
    filters: ["Web app"],
    frequency: "weekly",
    content: content("activity", { activity: reportsActivity }),
    stillUpdating: false,
    attached: true,
    reportUrl: "https://app.hyperlocalise.com/org/acme/reports",
    settingsUrl: "https://app.hyperlocalise.com/org/acme/reports#report-emails",
    brandLogoUrl: "/images/logo/logomark-light-mode.png",
  } satisfies ReportEmailProps,
  loaders: [
    async (context) => ({
      html: await render(<ReportEmail {...(context.args as ReportEmailProps)} />),
    }),
  ],
  render: (_args, { loaded }) => (
    <EmailHtmlPreview html={typeof loaded.html === "string" ? loaded.html : ""} />
  ),
} satisfies Meta<ReportEmailProps>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Activity: Story = {
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(await canvas.findByRole("heading", { name: "Activity" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Open the report" })).toBeInTheDocument();
    await expect(canvas.getByRole("link", { name: "Change or stop it" })).toHaveAttribute(
      "href",
      "https://app.hyperlocalise.com/org/acme/reports#report-emails",
    );
  },
};

/** A long table keeps its first rows; the report has the rest. */
export const LongWordCounts: Story = {
  args: {
    title: "Word counts",
    filters: [],
    content: content("words", {
      wordCounts: {
        unit: "words",
        step: "translation",
        mode: "arrived",
        groupBy: "project",
        ...createReportsWordCounts({ groupCount: 64, uncounted: 12 }),
      },
    }),
    stillUpdating: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = await emailCanvas(canvasElement);
    await expect(await canvas.findByText("62 more in the report.")).toBeInTheDocument();
  },
};

export const Costs: Story = {
  args: {
    title: "Costs",
    dates: "1 Oct 2026 to 31 Oct 2026",
    frequency: "monthly",
    content: content("costs", { costs: reportsCosts }),
  },
};

/** The widest table, on a phone. */
export const BudgetsOnPhone: Story = {
  args: {
    title: "Budgets",
    dates: "As of 19 Oct 2026",
    frequency: "daily",
    content: content("budgets", { budgets: reportsBudgets }),
  },
  globals: { viewport: { value: "mobile1", isRotated: false } },
};

export const NothingToList: Story = {
  args: {
    title: "Word counts",
    content: content("words", {
      wordCounts: {
        unit: "words",
        step: "translation",
        mode: "finished",
        groupBy: "project",
        ...createReportsWordCounts({ rows: [], total: 0, groupCount: 0 }),
      },
    }),
    attached: false,
  },
};
