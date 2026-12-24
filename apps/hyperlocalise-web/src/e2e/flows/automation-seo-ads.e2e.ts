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
/**
 * Automations that look up keywords in Ahrefs or Semrush, and make paid ads through Zernio. The three
 * services are mocks (docker/seo-tools-mock-e2e and docker/zernio-mock-e2e). The AI mock plays the
 * agents, and calls the tools that the automation's instructions name with MOCK_AI_CALL_TOOL.
 */
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { connectionDisconnectDialogMessages as disconnectMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/connection-disconnect-dialog.messages";
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { semrushConnectionPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/semrush-connection-panel.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  chooseFormMenuItem,
  createAutomation,
  startNewAutomation,
} from "../helpers/automation-fixture";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { connectWithToken, runServiceAutomation } from "../helpers/marketing-email-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import {
  apiKeyRow,
  connectWithApiKey,
  createSeoKey,
  createZernioKey,
  expectKeyRefused,
  readSeoCalls,
  readZernioCampaigns,
  revokeSeoKey,
  revokeZernioKey,
} from "../helpers/seo-ads-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

/** A tool that the agent is told to call, with its input. */
type ToolCall = [name: string, input: Record<string, unknown>];

async function signInWithProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "SEO and ads E2E");
  return { page, identity, project };
}

/** Makes an automation in the app with one tool, and with one of its connections if it has them. */
async function createToolAutomation(
  page: Page,
  project: NativeProjectFixture,
  { tool, connection, calls }: { tool: string; connection?: string; calls: ToolCall[] },
) {
  await startNewAutomation(page, project, `Growth ${randomUUID().slice(0, 8)}`);
  await page
    .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
    .fill(
      calls.map(([name, input]) => `MOCK_AI_CALL_TOOL ${name} ${JSON.stringify(input)}`).join("\n"),
    );
  await chooseFormMenuItem(page, uiText(formMessages.addTool), tool);
  if (connection) {
    await page
      .getByRole("combobox", { name: uiText(formMessages.selectConnection), exact: true })
      .click();
    await page.getByRole("option", { name: connection, exact: true }).click();
  }
  return createAutomation(page);
}

type StepResults = Record<string, { summary: string }>;

/** What the agent that used this tool said at the end of a run. */
function summaryOf(run: { output: unknown }, tool: string) {
  const { orchestratorStepResults } = run.output as { orchestratorStepResults?: StepResults };
  return orchestratorStepResults?.[tool]?.summary;
}

describe("looking up keywords in an automation", () => {
  useE2eBrowser();

  // @journey flow.automation.seo
  it(
    "asks Ahrefs for the keywords of a market, and reports the numbers",
    async () => {
      const { page, identity, project } = await signInWithProject();
      const key = await createSeoKey("ahrefs", [
        { keyword: "sac à dos", country: "fr", volume: 27_100, difficulty: 34 },
        { keyword: "sac à dos", country: "be", volume: 1_900, difficulty: 12 },
      ]);
      await connectWithToken(identity, "ahrefs", key);
      const input = { country: "fr", select: "keyword,volume,difficulty", keywords: "sac à dos" };
      const automationId = await createToolAutomation(page, project, {
        tool: uiText(formMessages.ahrefs),
        calls: [["keywords-explorer-overview", input]],
      });

      const run = await runServiceAutomation(page, project, automationId);
      expect(run).toMatchObject({ status: "succeeded", error: null });
      expect(await readSeoCalls(key)).toEqual([
        { name: "keywords-explorer-overview", arguments: input },
      ]);
      expect(summaryOf(run, "use_ahrefs")).toContain("27100");
      expect(summaryOf(run, "use_ahrefs")).not.toContain("1900");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.seo
  it(
    "asks Semrush with the API key saved in Integrations, until Semrush refuses the key",
    async () => {
      const { page, identity, project } = await signInWithProject();
      await expectKeyRefused(page, identity, "semrush");

      const key = await createSeoKey("semrush", [
        { keyword: "rucksack", country: "de", volume: 90_500, difficulty: 61 },
      ]);
      await connectWithApiKey(page, identity, "semrush", key, "Team Semrush");
      const report = { report: "phrase_this", params: { phrase: "rucksack", database: "de" } };
      const automationId = await createToolAutomation(page, project, {
        tool: uiText(formMessages.semrush),
        connection: "Team Semrush",
        calls: [
          ["get_report_schema", { report: "phrase_this" }],
          ["execute_report", report],
        ],
      });
      const run = await runServiceAutomation(page, project, automationId);
      expect(run).toMatchObject({ status: "succeeded", error: null });
      const calls = await readSeoCalls(key);
      expect(calls.map(({ name }) => name)).toEqual(["get_report_schema", "execute_report"]);
      expect(calls[1]!.arguments).toEqual(report);
      expect(summaryOf(run, "use_semrush")).toContain("90500");

      // An automation still uses the connection, so it stays.
      await openIntegrations(page, identity);
      const row = apiKeyRow(page, "semrush");
      await row
        .getByRole("button", { name: uiText(integrationRowMessages.manage) })
        .click({ timeout: UI_TIMEOUT_MS });
      await row
        .getByRole("button", { name: uiText(disconnectMessages.label, { name: "Team Semrush" }) })
        .click();
      const question = page.getByRole("alertdialog");
      await question
        .getByRole("button", { name: uiText(disconnectMessages.confirm, { service: "Semrush" }) })
        .click();
      await question
        .getByText(uiText(semrushConnectionPanelMessages.deleteInUse))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await revokeSeoKey(key);
      const later = await runServiceAutomation(page, project, automationId);
      expect(later.status).toBe("failed");
      expect(await readSeoCalls(key)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("making paid ads in an automation", () => {
  useE2eBrowser();

  // @journey flow.automation.ads
  it(
    "makes a paused ad for a market, and does not make it again for a repeated request",
    async () => {
      const { page, identity, project } = await signInWithProject();
      await expectKeyRefused(page, identity, "zernio");

      const key = await createZernioKey([{ _id: "acc_meta", platform: "metaads", name: "Shop" }]);
      await connectWithApiKey(page, identity, "zernio", key, "Shop ads");
      const ad = {
        accountId: "acc_meta",
        adAccountId: "act_1",
        name: "Soldes d'été",
        goal: "traffic",
        budgetAmount: 20,
        budgetType: "daily",
        headline: "Jusqu'à -50 %",
        body: "Profitez des soldes.",
        linkUrl: "https://shop.example/fr",
        targeting: { countries: ["FR"] },
        idempotencyKey: `summer-${randomUUID()}`,
      };
      const automationId = await createToolAutomation(page, project, {
        tool: uiText(formMessages.zernio),
        connection: "Shop ads",
        calls: [
          ["zernio_list_accounts", {}],
          ["zernio_create_ad", ad],
          ["zernio_create_ad", ad],
        ],
      });
      const run = await runServiceAutomation(page, project, automationId);
      expect(run).toMatchObject({ status: "succeeded", error: null });
      expect(summaryOf(run, "use_zernio")).toContain("Ad created");

      // Nobody asked to spend money, so the ad waits for a person to start it.
      const campaigns = [
        {
          name: ad.name,
          status: "PAUSED",
          ads: [
            expect.objectContaining({
              name: ad.name,
              configuredStatus: "PAUSED",
              goal: "traffic",
              budget: { amount: 20, type: "daily" },
              creative: { headline: ad.headline, body: ad.body, linkUrl: ad.linkUrl },
              targeting: { countries: ["FR"] },
            }),
          ],
        },
      ];
      expect(await readZernioCampaigns(key)).toEqual(campaigns);

      await revokeZernioKey(key);
      const later = await runServiceAutomation(page, project, automationId);
      expect(summaryOf(later, "use_zernio")).toContain("Invalid API key");
      expect(await readZernioCampaigns(key)).toEqual(campaigns);
    },
    TEST_TIMEOUT_MS,
  );
});
