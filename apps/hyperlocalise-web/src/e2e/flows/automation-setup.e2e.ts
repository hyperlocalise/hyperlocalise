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
 * The ways a manager sets an automation up: on a schedule, from a ready-made one, with the assistant,
 * with a skill and with the tools of an MCP server. The AI mock plays the assistant and each run.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { slackChannelFieldMessages } from "@/packages/automations/choosing-channels/slack-channel-field.messages";
import { askingTheAssistantMessages as assistantMessages } from "@/packages/automations/asking-the-assistant/asking-the-assistant.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationUndoMessages as undoMessages } from "@/packages/automations/editing-automations/automation-undo.messages";
import { workspaceAutomationFormMessages as formMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/workspace-automation-form.messages";
import { choosingTriggersMessages } from "@/packages/automations/choosing-triggers/choosing-triggers.messages";
import { integrationRowMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/integration-row.messages";
import { mcpServerAllowedToolsMessages as mcpToolsMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/mcp-server-allowed-tools.messages";
import { mcpServerConnectionPanelMessages as mcpMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/integrations/_components/mcp-server-connection-panel.messages";
import { automationTimeZoneSelectMessages as timeZoneMessages } from "@/components/automation/automation-time-zone-select.messages";
import { formatAutomationTimeZoneLabel } from "@/lib/agents/automation-time-zones";
import { getWorkspaceAutomationSkill } from "@/lib/agents/workspace-automation-skills";
import { db, schema } from "@/lib/database/client";
import { assistantUndoStepsMessages } from "@/packages/automations/editing-automations/assistant-undo-steps.messages";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  openPage,
  useE2eBrowser,
  waitForSettledPage,
} from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  chooseFormMenuItem,
  createAutomation,
  formButton,
  INSTRUCTIONS,
  nameField,
  openAutomation,
  readAutomation,
  readAutomationRuns,
  startNewAutomation,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import { runCron } from "../helpers/cron";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, chooseOption, switchTo } from "../helpers/job-template-fixture";
import { openMembersPage, removeMember } from "../helpers/members";
import { openIntegrations } from "../helpers/pipes-fixture";
import {
  connectSlack,
  createSlackWorkspace,
  inviteSlackBot,
  readSlackChannel,
} from "../helpers/slack-fixture";
import { uiText } from "../helpers/ui-text";
import { openMcpServer, readMcpToolCalls, setWebhookAnswers } from "../helpers/webhook-fixture";

const TEST_TIMEOUT_MS = 300_000;
const SERVER_WORK = { timeout: 30_000 };
/** The job that starts every automation whose time has come. */
const SCHEDULE_CRON = "github-repository-automation-dispatch";
const TIME_ZONE = "Pacific/Auckland";
const HOUR = 9;

const unique = (name: string) => `${name} ${randomUUID().slice(0, 8)}`;

async function provisionProject() {
  const page = getE2ePage();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Automation setup E2E");
  return { page, owner, project };
}

/** The full hour of the day at `date` in the automation's time zone, such as "09:00". */
function localTime(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

/** Makes the automation's next run due, as if its time had come this many minutes ago. */
async function makeDue(automationId: string, minutesAgo: number) {
  await db
    .update(schema.workspaceAutomations)
    .set({ nextRunAt: new Date(Date.now() - minutesAgo * 60_000) })
    .where(eq(schema.workspaceAutomations.id, automationId));
}

/** Calls the API of the Integrations page's MCP servers, as the person signed in on this page. */
async function mcpServersRequest(
  page: Page,
  project: NativeProjectFixture,
  method: "GET" | "POST" | "PATCH",
  data?: Record<string, unknown>,
  path = "",
) {
  const response = await page.request.fetch(
    e2eUrl(`/api/orgs/${project.organizationSlug}/mcp-server-connections${path}`),
    { method, data },
  );
  return { status: response.status(), text: await response.text() };
}

/** Presses Create and returns the new automation, which must be stored under this name. */
async function create(page: Page, name: string) {
  const id = await createAutomation(page);
  const automation = await readAutomation(id);
  expect(automation.name).toBe(name);
  return automation;
}

describe("setting up an automation", () => {
  useE2eBrowser();

  // @journey flow.automation.schedule
  it(
    "runs once a day at the hour of its own time zone, also after its maker has left",
    async () => {
      const { page, owner, project } = await provisionProject();
      const name = unique("Daily questions");
      await startNewAutomation(page, project, name);
      await chooseFormMenuItem(
        page,
        uiText(choosingTriggersMessages.manual),
        uiText(choosingTriggersMessages.scheduled),
      );
      await chooseOption(
        page,
        page.getByRole("combobox", {
          name: uiText(choosingTriggersMessages.cadenceAriaLabel),
          exact: true,
        }),
        uiText(choosingTriggersMessages.cadenceDay),
      );
      const hour = page.getByRole("combobox", {
        name: uiText(choosingTriggersMessages.hourAriaLabel),
        exact: true,
      });
      await hour.click();
      await page.getByRole("option").nth(HOUR).click();
      await page
        .getByRole("button", { name: uiText(formMessages.scheduleTimezoneAriaLabel) })
        .click();
      await page.getByPlaceholder(uiText(timeZoneMessages.searchPlaceholder)).fill(TIME_ZONE);
      await page
        .getByRole("option", { name: formatAutomationTimeZoneLabel(TIME_ZONE), exact: true })
        .click();
      await chooseFormMenuItem(
        page,
        uiText(formMessages.addTool),
        uiText(formMessages.issuesToolsMenu),
        uiText(formMessages.createIssue),
      );
      const { id, triggerConfig, nextRunAt } = await create(page, name);
      expect(triggerConfig).toMatchObject({
        mode: "scheduled",
        schedule: { cadence: "daily", hourUtc: HOUR, timezone: TIME_ZONE },
      });
      expect(localTime(nextRunAt!)).toBe("09:00");
      const dayMs = 24 * 60 * 60_000;
      expect(nextRunAt!.getTime()).toBeGreaterThan(Date.now());
      // An hour more, for the day on which the clocks go back.
      expect(nextRunAt!.getTime()).toBeLessThanOrEqual(Date.now() + dayMs + 60 * 60_000);

      // Its time has not come.
      await runCron(SCHEDULE_CRON);
      expect(await readAutomationRuns(id)).toEqual([]);

      // Its time has come. Two servers that look at once start it once.
      await makeDue(id, 1);
      await Promise.all([runCron(SCHEDULE_CRON), runCron(SCHEDULE_CRON)]);
      expect(await waitForAutomationRuns(id, 1)).toMatchObject({
        status: "succeeded",
        triggerSource: "scheduled",
        output: { createIssue: { createdCount: 1 } },
      });
      expect((await readAutomation(id)).nextRunAt).toEqual(nextRunAt);
      await runCron(SCHEDULE_CRON);
      expect(await readAutomationRuns(id)).toHaveLength(1);

      // Yesterday's run hangs. Today's starts all the same.
      const hanging = (await readAutomationRuns(id))[0]!.id;
      const setStatus = (status: "running" | "succeeded") =>
        db
          .update(schema.workspaceAutomationRuns)
          .set({ status })
          .where(eq(schema.workspaceAutomationRuns.id, hanging));
      await setStatus("running");
      await makeDue(id, 2);
      await runCron(SCHEDULE_CRON);
      await expect
        .poll(async () => (await readAutomationRuns(id)).map(({ status }) => status), SERVER_WORK)
        .toEqual(["running", "succeeded"]);
      await setStatus("succeeded");

      // The person who made it leaves the workspace.
      const maker = await addTeammate(owner, project.organizationId, "admin", {
        firstName: "Moana",
        lastName: "Reyes",
      });
      await db
        .update(schema.workspaceAutomations)
        .set({ authorUserId: maker.userId })
        .where(eq(schema.workspaceAutomations.id, id));
      await openMembersPage(page, owner);
      await removeMember(page, maker.identity.email);
      await makeDue(id, 3);
      await runCron(SCHEDULE_CRON);
      expect(await waitForAutomationRuns(id, 3)).toMatchObject({ status: "succeeded" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.template > flow.automation.skill
  it(
    "starts from a ready-made automation, which follows its skills and posts to Slack",
    async () => {
      const { page, owner, project } = await provisionProject();
      const slack = await createSlackWorkspace({
        name: "Harbour Tea",
        people: [{ name: "ann", email: owner.email }],
        channels: ["research"],
      });
      const [ann] = slack.people;
      const channel = slack.channels.find(({ name }) => name === "research")!;
      await connectSlack(page, owner, slack, ann!);
      await inviteSlackBot(slack, ann!, channel.id);

      await openPage(
        page,
        organizationPath(project.organizationSlug, "/automations/create"),
        "page-automations-create",
      );
      await waitForSettledPage(page);
      const template = page.getByRole("link").filter({ hasText: "Daily web research" });
      const all = page.getByRole("button", { name: /^Show all \d+ templates$/ });
      await page.getByRole("tab", { name: "Popular", exact: true }).click();
      await all.click();
      await template.click();
      await page.getByTestId("page-automation-new").waitFor({ state: "visible", ...SERVER_WORK });
      expect(await nameField(page).inputValue()).toBe("Daily web research");
      await waitForSettledPage(page);

      const name = unique("Tea news");
      await nameField(page).fill(name);
      await chooseFormMenuItem(page, uiText(formMessages.selectProject), project.projectName);
      await page
        .getByPlaceholder(uiText(formMessages.instructionsWithSkillsPlaceholder))
        .fill("MOCK_AI_AGENT_ANSWER Green tea sells best in Lyon.");
      await page
        .getByLabel(uiText(slackChannelFieldMessages.channelLabel), { exact: true })
        .fill(channel.id);
      // One more skill, which brings its own tools.
      const skill = getWorkspaceAutomationSkill("file-issues-for-findings")!;
      await formButton(page, uiText(formMessages.addSkill)).click();
      await page
        .getByRole("menuitem", { name: uiText(formMessages.skillCategoryReport), exact: true })
        .press("ArrowRight");
      await page.getByRole("menuitem").filter({ hasText: skill.name }).click();
      const { id, skillIds, triggerConfig, toolConfig } = await create(page, name);
      expect(skillIds).toEqual(["research-web", "post-to-slack", skill.id]);
      expect(triggerConfig).toMatchObject({
        mode: "scheduled",
        schedule: { cadence: "daily", hourUtc: 8 },
      });
      expect(toolConfig).toMatchObject({
        webSearch: { enabled: true },
        createIssue: { enabled: true },
        slack: { enabled: true, channelId: channel.id },
      });

      const before = (await readSlackChannel(ann!, channel.id)).length;
      await formButton(page, uiText(detailMessages.runNow)).click();
      expect(await waitForAutomationRuns(id, 1)).toMatchObject({
        status: "succeeded",
        triggerSource: "manual",
        error: null,
        output: { createIssue: { createdCount: 1 } },
      });
      const messages = (await readSlackChannel(ann!, channel.id)).slice(before);
      expect(messages).toHaveLength(1);
      expect(messages[0]).toMatchObject({ user: slack.botUserId });
      expect(messages[0]!.text).toContain(name);
      // The agent was told what each skill says, and the one that searches was told how to research.
      for (const rule of [
        "Separate confirmed facts from speculation.",
        "File at most 20 issues in a run.",
      ]) {
        expect((await aiRequestsWithText(name, rule)).length, rule).toBeGreaterThan(0);
      }
      expect(
        (await aiRequestsWithText(`What is new for ${name}?`, "Keep the brief short enough"))
          .length,
      ).toBeGreaterThan(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.assistant
  it(
    "is set up by the assistant from a description, and the person can take that back",
    async () => {
      const { page, project } = await provisionProject();
      const name = unique("Review findings");
      await startNewAutomation(page, project, "Untitled");
      await formButton(page, uiText(assistantMessages.openButton)).click();
      const proposal = {
        name,
        instructions: null,
        trigger: {
          mode: "scheduled",
          cadence: "weekly",
          hour: 7,
          dayOfWeek: 5,
          timeZone: TIME_ZONE,
          githubEvents: null,
          branches: null,
        },
        addSkillIds: ["file-issues-for-findings"],
        removeSkillIds: [],
      };
      await page
        .getByRole("textbox", { name: uiText(assistantMessages.composerLabel), exact: true })
        .fill(
          `File issues every Friday. MOCK_AI_CALL_TOOL update_automation_setup ${JSON.stringify(proposal)}`,
          SERVER_WORK,
        );
      await page
        .getByRole("button", { name: uiText(assistantMessages.composerSend), exact: true })
        .click();
      await expect.poll(() => nameField(page).inputValue(), SERVER_WORK).toBe(name);
      // It says what it changed: the name, the schedule and the skill.
      await page
        .getByText(uiText(assistantMessages.toolUpdatedCount, { count: 3 }))
        .first()
        .waitFor({ state: "visible", ...SERVER_WORK });

      const inHistory = (label: string): Locator =>
        page.getByRole("button", { name: label, exact: true }).first();
      await inHistory(uiText(undoMessages.undo)).click();
      await page
        .getByRole("alertdialog", { name: uiText(assistantUndoStepsMessages.undoTitle) })
        .getByRole("button", { name: uiText(assistantUndoStepsMessages.undoConfirm), exact: true })
        .click();
      await expect.poll(() => nameField(page).inputValue()).toBe("Untitled");
      await formButton(page, uiText(choosingTriggersMessages.manual)).waitFor({ state: "visible" });
      await inHistory(uiText(undoMessages.redo)).click();
      await expect.poll(() => nameField(page).inputValue()).toBe(name);

      expect(await create(page, name)).toMatchObject({
        instructions: INSTRUCTIONS,
        skillIds: ["file-issues-for-findings"],
        triggerConfig: {
          mode: "scheduled",
          schedule: { cadence: "weekly", hourUtc: 7, dayOfWeek: 5, timezone: TIME_ZONE },
        },
        toolConfig: { createIssue: { enabled: true } },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.mcp
  it(
    "calls only the tools an admin ticked on the MCP server it was given",
    async () => {
      const { page, owner, project } = await provisionProject();
      const token = `mcp-${randomUUID()}`;
      const server = await openMcpServer({
        token,
        tools: [
          {
            name: "terms.search",
            title: "Search terms",
            description: "Finds terms in the term bank.",
            answer: "Kombucha is approved.",
          },
          {
            name: "terms.delete",
            title: "Delete a term",
            description: "Removes a term for good.",
            answer: "Deleted.",
          },
        ],
      });
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      const row = page
        .getByTestId("integration-row")
        .filter({ hasText: uiText(mcpMessages.rowDescription) });
      await row
        .getByRole("button", { name: uiText(integrationRowMessages.connect), exact: true })
        .click(SERVER_WORK);
      const field = (label: string) => row.getByLabel(label, { exact: true });
      await field(uiText(mcpMessages.displayNameLabel)).fill("Term bank");
      await field(uiText(mcpMessages.serverUrlLabel)).fill(server.url);
      await chooseOption(
        page,
        field(uiText(mcpMessages.authKindLabel)),
        uiText(mcpMessages.authBearer),
      );
      await field(uiText(mcpMessages.bearerTokenLabel)).fill(token);
      await row.getByRole("button", { name: uiText(mcpMessages.save), exact: true }).click();
      await row
        .getByText(uiText(mcpMessages.tokenConfigured, { suffix: `••••${token.slice(-4)}` }))
        .waitFor({ state: "visible", ...SERVER_WORK });
      const listed = await mcpServersRequest(page, project, "GET");
      expect(listed.status).toBe(200);
      expect(listed.text).toContain(server.url);
      expect(listed.text).not.toContain(token);
      const [{ id: connectionId }] = (
        JSON.parse(listed.text) as { mcpServerConnections: [{ id: string }] }
      ).mcpServerConnections;

      // The new server's tools open by themselves, and none is ticked.
      const search = row.getByRole("checkbox", { name: "Search terms", exact: true });
      await search.waitFor({ state: "visible", ...SERVER_WORK });
      expect(await row.getByRole("checkbox").count()).toBe(2);
      expect(await row.getByRole("checkbox", { checked: true }).count()).toBe(0);
      await row
        .getByText(uiText(mcpToolsMessages.noneAllowed))
        .waitFor({ state: "visible", ...SERVER_WORK });

      // The same server twice, and addresses inside our own network.
      const connect = (address: string, bearerToken?: string) =>
        mcpServersRequest(page, project, "POST", {
          displayName: "Another",
          serverUrl: address,
          authKind: bearerToken ? "bearer" : "none",
          bearerToken,
        });
      expect(await connect(server.url)).toMatchObject({
        status: 409,
        text: expect.stringContaining("mcp_server_connection_duplicate_url"),
      });
      for (const address of ["http://127.0.0.1:3000/mcp", "http://169.254.169.254/mcp"]) {
        expect(await connect(address), address).toMatchObject({
          status: 400,
          text: expect.stringContaining("mcp_server_url_invalid"),
        });
      }
      // A public name that leads to a private address, and a server that refuses the token.
      for (const [address, reason] of [
        ["https://api.openai.com/mcp", "mcp_server_unreachable"],
        [
          (await openMcpServer({ token: "another-token", tools: [] })).url,
          "mcp_server_sign_in_refused",
        ],
      ] as const) {
        const other = await connect(address, "wrong-token");
        expect(other.status).toBe(201);
        const { mcpServerConnection } = JSON.parse(other.text) as {
          mcpServerConnection: { id: string };
        };
        expect(
          await mcpServersRequest(
            page,
            project,
            "GET",
            undefined,
            `/${mcpServerConnection.id}/tools`,
          ),
        ).toMatchObject({ status: 502, text: expect.stringContaining(reason) });
      }

      // Nothing is ticked yet: the form warns, and the run says why it failed.
      const name = unique("Term check");
      await startNewAutomation(page, project, name);
      await chooseFormMenuItem(page, uiText(formMessages.addTool), uiText(formMessages.mcpServer));
      await chooseOption(
        page,
        page.getByRole("combobox", { name: uiText(formMessages.selectConnection), exact: true }),
        "Term bank",
      );
      const warning = page.getByText(uiText(formMessages.mcpServerNoAllowedTools));
      await warning.waitFor({ state: "visible" });
      await page
        .getByPlaceholder(uiText(formMessages.instructionsPlaceholder))
        .fill('MOCK_AI_CALL_TOOL terms_search {"query":"kombucha"}');
      const { id, toolConfig } = await create(page, name);
      expect(toolConfig).toMatchObject({
        mcp: { enabled: true, connectionId },
      });
      const runNow = async (count: number) => {
        await formButton(page, uiText(detailMessages.runNow)).click(SERVER_WORK);
        return waitForAutomationRuns(id, count);
      };
      expect(await runNow(1)).toMatchObject({
        status: "failed",
        error: { message: expect.stringContaining("No tools are allowed") },
      });
      expect(await readMcpToolCalls(server)).toEqual([]);

      // The admin ticks one tool.
      await openIntegrations(page, owner);
      await waitForSettledPage(page);
      await row
        .getByRole("button", { name: uiText(integrationRowMessages.manage), exact: true })
        .click(SERVER_WORK);
      const termBank = row.getByRole("listitem").filter({ hasText: "Term bank" });
      const toggle = termBank.getByRole("button", {
        name: uiText(mcpToolsMessages.chooseTools),
        exact: true,
      });
      // First the server is down. The page says so, and asks again when told to.
      await setWebhookAnswers(server, Array(4).fill({ status: 503 }));
      await toggle.click();
      await termBank
        .getByText(uiText(mcpToolsMessages.unreachable))
        .waitFor({ state: "visible", ...SERVER_WORK });
      await setWebhookAnswers(server, []);
      await termBank
        .getByRole("button", { name: uiText(mcpToolsMessages.tryAgain), exact: true })
        .click();
      await termBank.getByRole("checkbox", { name: "Search terms", exact: true }).click();
      await termBank
        .getByRole("button", { name: uiText(mcpToolsMessages.save), exact: true })
        .click();
      await termBank
        .getByText(uiText(mcpToolsMessages.allowedCount, { count: 1 }))
        .waitFor({ state: "visible", ...SERVER_WORK });

      await openAutomation(page, project.organizationSlug, id);
      await waitForSettledPage(page);
      expect(await warning.count()).toBe(0);
      expect(await runNow(2)).toMatchObject({
        status: "succeeded",
        error: null,
        output: {
          orchestratorStepResults: {
            use_mcp_server: { summary: expect.stringContaining("Kombucha is approved.") },
          },
        },
      });
      expect(await readMcpToolCalls(server)).toEqual(["terms.search"]);

      // Told to use the other tool, the run has no such tool to call.
      const setInstructions = (instructions: string) =>
        db
          .update(schema.workspaceAutomations)
          .set({ instructions })
          .where(eq(schema.workspaceAutomations.id, id));
      await setInstructions('MOCK_AI_CALL_TOOL terms_delete {"term":"kombucha"}');
      expect(await runNow(3)).toMatchObject({
        output: {
          orchestratorStepResults: {
            use_mcp_server: {
              summary: expect.stringContaining("No such tool: terms_delete, only terms_search"),
            },
          },
        },
      });
      expect(await readMcpToolCalls(server)).toEqual(["terms.search"]);

      // The server is down during a run.
      await setWebhookAnswers(server, Array(4).fill({ status: 503 }));
      expect(await runNow(4)).toMatchObject({
        status: "failed",
        error: { message: expect.stringContaining("could not be reached") },
      });

      // A translator can neither connect a server, nor tick its tools or change the automation.
      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tao",
        lastName: "Lin",
      });
      await switchTo(page, translator);
      expect((await connect("https://terms.example.com/mcp")).status).toBe(403);
      const tick = await mcpServersRequest(
        page,
        project,
        "PATCH",
        { allowedTools: ["terms.delete"] },
        `/${connectionId}`,
      );
      expect(tick.status).toBe(403);
      const change = await page.request.patch(
        e2eUrl(`/api/orgs/${project.organizationSlug}/automations/${id}`),
        { data: { name: "Taken over" } },
      );
      expect(change.status()).toBe(403);
      expect((await readAutomation(id)).name).toBe(name);
    },
    TEST_TIMEOUT_MS,
  );
});
