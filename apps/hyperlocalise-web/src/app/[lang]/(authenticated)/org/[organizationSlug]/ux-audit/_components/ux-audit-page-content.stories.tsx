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
import { http, HttpResponse } from "msw";
import { expect, screen } from "storybook/test";

import type { UxAuditWire } from "@/lib/ux-audit/types";

import { UxAuditPageContent } from "./ux-audit-page-content";

const base = "*/v1/orgs/:organizationSlug/ux-audits";

const firstCheck = { checkout: null, fixed: [], previous: null };

const finishedAudit: UxAuditWire = {
  id: "audit-1",
  siteKey: "tandemnotes.example",
  status: "finished",
  completedAt: "2026-12-26T09:00:00.000Z",
  pageCount: 9,
  includesCheckout: false,
  siteVerified: false,
  nextRunAt: null,
  markets: [
    {
      country: "JP",
      locale: "ja-JP",
      status: "checked",
      reason: null,
      page: null,
      device: null,
      ...firstCheck,
      findings: [
        {
          id: "finding-1",
          problemId: "problem-1",
          isNew: false,
          dismissed: false,
          issues: [],
          title: "Prices show in US dollars",
          headline: "Visitors from Japan see US dollar prices",
          reason: "They can't tell what they will pay.",
          advice: "Show yen on the pricing page.",
          page: "pricing",
          pageUrl: "https://tandemnotes.example/pricing",
          devices: ["phone", "desktop"],
          impact: 8,
          confidence: 9,
          ease: 5,
          capture: { fileId: "file_1", width: 390, height: 2400 },
          captureNote: "Dollar prices",
          region: { x: 0.1, y: 0.2, width: 0.8, height: 0.1 },
          element: "main > p",
          found: "$49",
          expected: "¥7,400",
          visitedAt: "2026-12-26T08:58:00.000Z",
          response: "200, text/html",
          loadMs: 1400,
        },
      ],
    },
    {
      country: "BR",
      locale: "pt-BR",
      status: "checked",
      reason: null,
      page: null,
      device: null,
      ...firstCheck,
      findings: [],
    },
  ],
};

const queuedAudit = (countries: readonly string[]): UxAuditWire => ({
  id: "audit-2",
  siteKey: "tandemnotes.example",
  status: "queued",
  completedAt: null,
  pageCount: 0,
  includesCheckout: false,
  siteVerified: false,
  nextRunAt: null,
  markets: countries.map((country) => ({
    country,
    locale: `en-${country}`,
    status: "queued",
    reason: null,
    page: null,
    device: null,
    ...firstCheck,
    findings: [],
  })),
});

const latest = (uxAudit: UxAuditWire | null) =>
  http.get(`${base}/latest`, () => HttpResponse.json({ uxAudit }));

const meta = {
  title: "App/UX audit/Page",
  component: UxAuditPageContent,
  parameters: {
    layout: "padded",
    nextjs: { appDirectory: true, navigation: { pathname: "/org/acme/ux-audit" } },
    msw: { handlers: [latest(finishedAudit)] },
  },
  args: { organizationSlug: "acme", canRunAudits: true, canCreateIssues: true },
} satisfies Meta<typeof UxAuditPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** What go-svc sends, on the report and on the page of one problem. */
export const Report: Story = {
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("tab", { name: /Problems/ }));
    await userEvent.click(await canvas.findByRole("button", { name: /US dollar/ }));
    await expect(await canvas.findByText("Show yen on the pricing page.")).toBeVisible();
    // Nothing is offered that can't be done yet.
    await expect(canvas.queryByRole("button", { name: /again/ })).toBeNull();
  },
};

const withProblem = (problem: Partial<UxAuditWire["markets"][number]["findings"][number]>) => ({
  ...finishedAudit,
  markets: finishedAudit.markets.map((market) => ({
    ...market,
    findings: market.findings.map((finding) => ({ ...finding, ...problem })),
  })),
});

/** A dismissed problem leaves the report until someone restores it. */
export const Dismissing: Story = {
  tags: ["!autodocs"],
  parameters: {
    msw: {
      handlers: [
        latest(finishedAudit),
        http.post(`${base}/problems/problem-1/dismiss`, () =>
          HttpResponse.json({ uxAudit: withProblem({ dismissed: true }) }),
        ),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^See fix: / }));
    await userEvent.click(await canvas.findByRole("button", { name: "Dismiss" }));
    await expect(await canvas.findByRole("button", { name: "Restore" })).toBeVisible();
  },
};

let sentToLinear = false;

/** The issue takes the place of the button. */
export const CreatingAnIssue: Story = {
  tags: ["!autodocs"],
  beforeEach: () => {
    sentToLinear = false;
  },
  parameters: {
    msw: {
      handlers: [
        http.get(`${base}/latest`, () =>
          HttpResponse.json({
            uxAudit: sentToLinear
              ? withProblem({
                  issues: [
                    { tracker: "linear", identifier: "ENG-12", url: "https://linear.app/i/ENG-12" },
                  ],
                })
              : finishedAudit,
          }),
        ),
        http.get("*/v1/orgs/:organizationSlug/linear/teams", () =>
          HttpResponse.json({ teams: [{ id: "team-1", key: "ENG", name: "Engineering" }] }),
        ),
        http.post("*/v1/orgs/:organizationSlug/linear/ux-problem-issues", async ({ request }) => {
          const body = (await request.json()) as { teamId: string; problemId: string };
          if (body.teamId !== "team-1" || body.problemId !== "problem-1") {
            return HttpResponse.json({ error: "bad_request" }, { status: 400 });
          }
          sentToLinear = true;
          return HttpResponse.json(
            {
              issue: { identifier: "ENG-12", url: "https://linear.app/i/ENG-12" },
              alreadySent: false,
            },
            { status: 201 },
          );
        }),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^See fix: / }));
    await userEvent.click(await canvas.findByRole("button", { name: "Create issue" }));
    await userEvent.click(await screen.findByRole("button", { name: "Linear" }));
    await userEvent.click(await screen.findByRole("menuitem", { name: /Engineering/ }));
    await expect(await canvas.findByRole("link", { name: /ENG-12/ })).toBeVisible();
  },
};

/** From an empty workspace to an audit that runs. */
export const FirstAudit: Story = {
  parameters: {
    msw: {
      handlers: [
        latest(null),
        http.get(`${base}/site`, () => HttpResponse.json({ verified: false })),
        http.post(`${base}/suggested-markets`, () =>
          HttpResponse.json({ countries: ["JP", "BR"] }),
        ),
        http.post(base, async ({ request }) => {
          const body = (await request.json()) as {
            siteUrl: string;
            markets: Array<{ country: string; locale: string }>;
            includesCheckout: boolean;
            repeatsWeekly: boolean;
          };
          if (
            body.markets.map(({ locale }) => locale).join() !== "ja-JP,pt-BR" ||
            body.includesCheckout ||
            !body.repeatsWeekly
          ) {
            return HttpResponse.json({ error: "invalid_markets" }, { status: 400 });
          }
          return HttpResponse.json(
            { uxAudit: queuedAudit(body.markets.map(({ country }) => country)) },
            { status: 202 },
          );
        }),
      ],
    },
  },
  play: async ({ canvas, userEvent }) => {
    await userEvent.type(
      await canvas.findByRole("textbox", { name: "Website" }),
      "tandemnotes.example",
    );
    await userEvent.tab();
    await expect(await canvas.findByRole("button", { name: "Remove Brazil" })).toBeVisible();
    // Checkout is only for verified sites.
    await expect(canvas.queryByRole("switch", { name: /checkout/ })).toBeNull();
    await expect(canvas.getByRole("switch", { name: "Repeat every week" })).toBeChecked();
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(await canvas.findByRole("button", { name: /Cancel|Stop/ })).toBeVisible();
  },
};

/** People who may not run audits still read them. */
export const ReadOnly: Story = {
  args: { canRunAudits: false, canCreateIssues: false },
  play: async ({ canvas }) => {
    await expect(await canvas.findByRole("tab", { name: /Problems/ })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /Run/ })).toBeNull();
  },
};

export const NotLoaded: Story = {
  parameters: {
    msw: { handlers: [http.get(`${base}/latest`, () => new HttpResponse(null, { status: 500 }))] },
  },
};
