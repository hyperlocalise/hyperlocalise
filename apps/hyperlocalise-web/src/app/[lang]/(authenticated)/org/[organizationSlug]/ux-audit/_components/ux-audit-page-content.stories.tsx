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
import { expect } from "storybook/test";

import type { UxAuditWire } from "@/lib/ux-audit/types";

import { UxAuditPageContent } from "./ux-audit-page-content";

const base = "*/v1/orgs/:organizationSlug/ux-audits";

const finishedAudit: UxAuditWire = {
  id: "audit-1",
  siteKey: "tandemnotes.example",
  status: "finished",
  completedAt: "2026-12-26T09:00:00.000Z",
  pageCount: 9,
  markets: [
    {
      country: "JP",
      locale: "ja-JP",
      status: "checked",
      reason: null,
      page: null,
      device: null,
      findings: [
        {
          id: "finding-1",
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
  markets: countries.map((country) => ({
    country,
    locale: `en-${country}`,
    status: "queued",
    reason: null,
    page: null,
    device: null,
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
  args: { organizationSlug: "acme", canRunAudits: true },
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
    await expect(canvas.queryByRole("button", { name: /Dismiss|Create|again/ })).toBeNull();
  },
};

/** From an empty workspace to an audit that runs. */
export const FirstAudit: Story = {
  parameters: {
    msw: {
      handlers: [
        latest(null),
        http.post(`${base}/suggested-markets`, () =>
          HttpResponse.json({ countries: ["JP", "BR"] }),
        ),
        http.post(base, async ({ request }) => {
          const body = (await request.json()) as {
            siteUrl: string;
            markets: Array<{ country: string; locale: string }>;
          };
          if (body.markets.map(({ locale }) => locale).join() !== "ja-JP,pt-BR") {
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
    // Checkout is only for verified sites, and that part isn't there yet.
    await expect(canvas.queryByRole("switch")).toBeNull();
    await userEvent.click(canvas.getByRole("button", { name: "Run audit" }));
    await expect(await canvas.findByRole("button", { name: /Cancel|Stop/ })).toBeVisible();
  },
};

/** People who may not run audits still read them. */
export const ReadOnly: Story = {
  args: { canRunAudits: false },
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
