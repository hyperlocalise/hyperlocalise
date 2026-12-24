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
 * The Crowdin steps of a visual workflow, against docker/crowdin-mock-e2e: pre-translate files, wait
 * until that is finished, choose who proofreads, give out the tasks and wait for the people. Then
 * what a run says when Crowdin refuses. Waiting runs go on through a scheduled job that works for
 * every workspace.
 */
import { randomInt, randomUUID } from "node:crypto";

import { describe, expect, it, vi } from "vite-plus/test";

import { useE2eBrowser } from "../fixtures/browser";
import { runCron } from "../helpers/cron";
import {
  loadCrowdinAccount,
  readCrowdinProjects,
  readCrowdinRequests,
  seedCrowdinConnection,
  setCrowdinMode,
  setCrowdinTaskStatus,
  type CrowdinMockProject,
  type CrowdinMockTask,
} from "../helpers/crowdin-glossary-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  patchWorkflow,
  readStepRuns,
  readWorkflow,
  readWorkflowRuns,
  recordStep,
  requestPublish,
  workflowRequest,
  type WorkflowDefinition,
  type WorkflowEdge,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import { provisionWorkflowWorkspace } from "../helpers/workflow-run-fixture";

const TEST_TIMEOUT_MS = 300_000;
/** The scheduled job that goes on with waiting runs. */
const RESUME_CRON = "github-repository-automation-dispatch";
const LANGUAGES = ["fr", "de", "ja"];

/**
 * A Crowdin project with two files. German has one translation from a person. Ana has two open tasks,
 * and Ben has one open and two that are over.
 */
function buildCrowdinWork() {
  const suffix = randomUUID().slice(0, 8);
  const base = randomInt(100_000, 900_000) * 100;
  const menu = { id: base + 1, name: `menu-${suffix}.json` };
  const legal = { id: base + 2, name: `legal-${suffix}.json` };
  const ana = { id: base + 21, username: `ana_${suffix}`, fullName: `Ana Moreau ${suffix}` };
  const ben = { id: base + 22, username: `ben_${suffix}`, fullName: `Ben Okafor ${suffix}` };
  const task = (
    offset: number,
    status: CrowdinMockTask["status"],
    { id, username }: { id: number; username: string },
  ): CrowdinMockTask => ({
    id: base + offset,
    title: `Earlier task ${offset} ${suffix}`,
    status,
    targetLanguageId: "fr",
    fileIds: [legal.id],
    assignees: [{ id, username }],
  });
  const project: CrowdinMockProject = {
    id: base,
    name: `Harbour Tea ${suffix}`,
    targetLanguageIds: LANGUAGES,
    members: [ana, ben],
    files: [menu, legal],
    strings: [
      { id: base + 11, fileId: menu.id, identifier: "tea.green", text: "Green tea" },
      { id: base + 12, fileId: menu.id, identifier: "tea.black", text: "Black tea" },
      { id: base + 13, fileId: legal.id, identifier: "terms", text: "Terms" },
    ],
    translations: [
      { id: base + 41, stringId: base + 11, languageId: "de", text: "Grüner Tee vom Hafen" },
    ],
    tasks: [
      task(31, "todo", ana),
      task(32, "in_progress", ana),
      task(33, "in_progress", ben),
      task(34, "done", ben),
      task(35, "closed", ben),
    ],
    preTranslationPolls: 2,
  };
  /** Has left the project. */
  const leaver = base + 23;
  return { project, menu, legal, ana, ben, leaver };
}

/** A workspace connected to that project, whose admin saves the workflows. */
async function provisionCrowdinWorkflows() {
  const { page, project: native, publish } = await provisionWorkflowWorkspace("Crowdin steps");
  const work = buildCrowdinWork();
  const bare = { ...buildCrowdinWork().project, targetLanguageIds: [] };
  const connect = async () => {
    const { token } = await seedCrowdinConnection({
      organizationId: native.organizationId,
      userIds: [native.userId],
      data: { projects: [work.project, bare], glossaries: [] },
    });
    return token;
  };
  /** Crowdin steps work as the person who last saved them. */
  const publishAsAdmin = async (name: string, nodes: WorkflowNode[], edges: WorkflowEdge[]) => {
    const workflow = await publish(name, nodes, edges);
    const { definition } = await readWorkflow(workflow.id);
    await patchWorkflow(page, native, workflow.id, {
      definition: definition as WorkflowDefinition,
    });
    expect(await requestPublish(page, native, workflow.id)).toMatchObject({ status: 200 });
    return workflow;
  };
  return { ...work, page, native, bare, connect, publish: publishAsAdmin };
}

/** What the app sent to this path under the project, oldest first. */
async function sentTo(token: string, projectId: number, path: string) {
  const requests = await readCrowdinRequests(token);
  return requests
    .filter((item) => item.method === "POST" && item.path === `/projects/${projectId}${path}`)
    .map(({ body }) => body);
}

async function readProject(token: string, projectId: number) {
  const projects = await readCrowdinProjects(token);
  return projects.find(({ id }) => id === projectId)!;
}

describe("Crowdin steps of a visual workflow", () => {
  useE2eBrowser();

  // @journey flow.crowdin.pretranslate > flow.crowdin.progress > flow.crowdin.tasks
  it(
    "pre-translates a file, gives the proofreading to whoever is least busy, and waits for them",
    async () => {
      const { project, menu, ana, ben, leaver, connect, publish } =
        await provisionCrowdinWorkflows();
      const token = await connect();
      const crowdinProjectId = String(project.id);
      const waitUntil = (id: string, condition: string): WorkflowNode => ({
        id,
        type: "flow.wait",
        config: {
          mode: "condition",
          condition,
          timeoutMs: 3_600_000,
          pollingIntervalMs: 1_000,
        },
      });
      const { id, start } = await publish(
        "Proofread the menu",
        [
          {
            id: "pretranslate",
            type: "action.crowdin_pre_translate",
            config: { crowdinProjectId, fileIds: "{{ trigger.body.files }}", method: "tm" },
          },
          {
            id: "translated",
            type: "action.crowdin_check_progress",
            config: {
              crowdinProjectId,
              fileIds: "{{ trigger.body.files }}",
              preTranslationId: "{{ nodes.pretranslate.preTranslationId }}",
            },
          },
          waitUntil("finished", "{{ nodes.translated.preTranslationFinished }}"),
          {
            id: "pick",
            type: "action.pick_assignee",
            config: {
              peopleSource: "crowdin",
              crowdinProjectId,
              strategy: "least_busy",
              rules: [],
              fallbackAssigneeIds: [leaver, ana.id, ben.id].map(String),
            },
          },
          {
            id: "tasks",
            type: "action.crowdin_create_task",
            config: {
              crowdinProjectId,
              fileIds: "{{ trigger.body.files }}",
              languageIds: "{{ nodes.pretranslate.languageIds }}",
              taskType: "proofread",
              assigneeIds: "{{ nodes.pick.assigneeId }}",
              title: "Proofread {{ trigger.body.name }}",
              description: "Keep the names of the teas.",
              dueAt: "{{ trigger.body.dueAt }}",
            },
          },
          {
            id: "proofread",
            type: "action.crowdin_check_progress",
            config: {
              crowdinProjectId,
              fileIds: "{{ trigger.body.files }}",
              taskIds: "{{ nodes.tasks.taskIds }}",
            },
          },
          waitUntil("done", "{{ nodes.proofread.tasksDone }}"),
          recordStep("report", {
            translated: "{{ nodes.proofread.translatedPercent }}",
            approved: "{{ nodes.proofread.approvedPercent }}",
          }),
        ],
        [
          ["trigger", "pretranslate"],
          ["pretranslate", "translated"],
          ["translated", "finished"],
          ["finished", "pick", "completed"],
          ["pick", "tasks"],
          ["tasks", "proofread"],
          ["proofread", "done"],
          ["done", "report", "completed"],
        ],
      );
      const dueAt = new Date(Date.now() + 3 * 86_400_000).toISOString();
      await start({ files: [menu.id], name: "the menu", dueAt });

      // The run waits until Crowdin has finished, and only then gives out the tasks.
      await vi.waitFor(
        async () => {
          await runCron(RESUME_CRON);
          expect(await sentTo(token, project.id, "/tasks")).toHaveLength(LANGUAGES.length);
        },
        { ...BACKGROUND_WORK, interval: 2_000 },
      );
      expect(await sentTo(token, project.id, "/pre-translations")).toEqual([
        {
          languageIds: LANGUAGES,
          fileIds: [menu.id],
          method: "tm",
          autoApproveOption: "none",
          translateUntranslatedOnly: true,
        },
      ]);
      expect(await sentTo(token, project.id, "/tasks")).toEqual(
        LANGUAGES.map((languageId) => ({
          title: "Proofread the menu",
          languageId,
          type: 1,
          fileIds: [menu.id],
          description: "Keep the names of the teas.",
          deadline: dueAt,
          assignees: [{ id: ben.id }],
        })),
      );

      // The people finish one task after the other. With one still open, the run goes on waiting.
      const made = (await readProject(token, project.id)).tasks
        .filter(({ title }) => title === "Proofread the menu")
        .map((task) => task.id);
      await setCrowdinTaskStatus(token, made.slice(1), "done");
      const run = (await readWorkflowRuns(id))[0]!;
      await vi.waitFor(
        async () => {
          await runCron(RESUME_CRON);
          const { proofread } = await readStepRuns(run.id);
          expect(proofread?.at(-1)?.output).toMatchObject({
            tasksDone: false,
            taskStatuses: [{ status: "todo" }, { status: "done" }, { status: "done" }],
          });
        },
        { ...BACKGROUND_WORK, interval: 2_000 },
      );
      expect((await readStepRuns(run.id)).report).toBeUndefined();
      await setCrowdinTaskStatus(token, made.slice(0, 1), "done");
      await vi.waitFor(
        async () => {
          await runCron(RESUME_CRON);
          expect(await readWorkflowRuns(id)).toMatchObject([{ status: "succeeded" }]);
        },
        { ...BACKGROUND_WORK, interval: 2_000 },
      );

      const steps = await readStepRuns(run.id);
      expect(steps.pick).toMatchObject([
        { output: { assigneeId: String(ben.id), assigneeName: ben.fullName, openJobs: 1 } },
      ]);
      expect(steps.tasks).toMatchObject([
        { output: { taskIds: made.map(String), languageIds: LANGUAGES, dueAt } },
      ]);
      // Everything is translated, and the machine approved none of it.
      expect(steps.report).toMatchObject([{ output: { translated: "100", approved: "0" } }]);
      const { translations, approvals } = await readProject(token, project.id);
      expect(approvals).toEqual([]);
      expect(
        translations.filter(({ languageId }) => languageId === "de").map(({ text }) => text),
      ).toEqual(["Grüner Tee vom Hafen", "[de] Black tea"]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.crowdin.pretranslate > flow.crowdin.progress
  it(
    "pre-translates only the chosen languages, with a machine translation engine or an AI prompt",
    async () => {
      const { project, menu, legal, connect, publish } = await provisionCrowdinWorkflows();
      const token = await connect();
      const crowdinProjectId = String(project.id);
      const preTranslate = (id: string, config: Record<string, unknown>): WorkflowNode => ({
        id,
        type: "action.crowdin_pre_translate",
        config: {
          crowdinProjectId,
          fileIds: `${menu.id}, ${legal.id}`,
          languageIds: "{{ trigger.body.languages }}",
          ...config,
        },
      });
      const { run } = await publish(
        "Pre-translate with an engine and a prompt",
        [
          preTranslate("engine", { method: "mt", engineId: "71" }),
          preTranslate("prompt", { method: "ai", aiPromptId: "82" }),
          {
            id: "progress",
            type: "action.crowdin_check_progress",
            config: { crowdinProjectId, languageIds: "fr,de" },
          },
        ],
        [
          ["trigger", "engine"],
          ["engine", "prompt"],
          ["prompt", "progress"],
        ],
      );

      const done = await run({ languages: ["fr", "de"] });
      expect(done.status, JSON.stringify(done.steps)).toBe("succeeded");
      const common = {
        languageIds: ["fr", "de"],
        fileIds: [menu.id, legal.id],
        autoApproveOption: "none",
        translateUntranslatedOnly: true,
      };
      expect(await sentTo(token, project.id, "/pre-translations")).toEqual([
        { ...common, method: "mt", engineId: 71 },
        { ...common, method: "ai", aiPromptId: 82 },
      ]);
      // Crowdin is still at work: only the person's translation counts, one string of three.
      expect(done.steps.progress?.at(-1)?.output).toMatchObject({
        translatedPercent: 16,
        approvedPercent: 0,
        isTranslated: false,
        languages: [
          { languageId: "fr", translationProgress: 0 },
          { languageId: "de", translationProgress: 33 },
        ],
      });

      const forgotten = await publish(
        "Pre-translate without an engine",
        [preTranslate("engine", { method: "mt" })],
        [["trigger", "engine"]],
      );
      const failed = await forgotten.run({ languages: ["fr"] });
      expect(failed.status).toBe("failed");
      expect(failed.steps.engine).toMatchObject([{ error: { code: "missing_crowdin_engine" } }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.crowdin.tasks > flow.error > flow.history
  it(
    "says why Crowdin gave out no tasks, and which ones it had made before it stopped",
    async () => {
      const { page, native, project, bare, menu, ana, leaver, connect, publish } =
        await provisionCrowdinWorkflows();
      const { id, run } = await publish(
        "Give out translation tasks",
        [
          {
            id: "tasks",
            type: "action.crowdin_create_task",
            config: {
              crowdinProjectId: "{{ trigger.body.project }}",
              fileIds: "{{ trigger.body.files }}",
              languageIds: "{{ trigger.body.languages }}",
              taskType: "translate",
              assigneeIds: "{{ trigger.body.people }}",
              title: "Translate the menu",
              dueAt: "{{ trigger.body.dueAt }}",
            },
          },
        ],
        [["trigger", "tasks"]],
      );
      const body = {
        project: String(project.id),
        files: [menu.id],
        languages: ["fr"],
        people: [ana.id],
        dueAt: "+3d",
      };
      const refusal = async (input: Record<string, unknown> = {}) => {
        const failed = await run({ ...body, ...input });
        expect(failed.status).toBe("failed");
        // Tried once: a second try could give out the same task twice.
        expect(failed.steps.tasks).toHaveLength(1);
        return failed.steps.tasks![0]!.error;
      };

      expect(await refusal()).toMatchObject({ code: "crowdin_not_connected" });
      const token = await connect();
      await setCrowdinMode(token, "unauthorized");
      expect(await refusal()).toMatchObject({ code: "crowdin_auth_invalid" });
      await setCrowdinMode(token, "read-only");
      expect(await refusal()).toMatchObject({ code: "crowdin_forbidden" });
      await setCrowdinMode(token, "fail");
      expect(await refusal()).toMatchObject({ code: "crowdin_request_failed" });
      await setCrowdinMode(token, "normal");
      expect(await refusal({ project: "1" })).toMatchObject({ code: "crowdin_not_found" });
      expect(await refusal({ project: String(bare.id), languages: "" })).toMatchObject({
        code: "missing_crowdin_languages",
      });
      expect(await refusal({ files: "menu.json" })).toMatchObject({
        code: "invalid_crowdin_files",
      });
      expect(await refusal({ dueAt: "next Friday" })).toMatchObject({ code: "invalid_due_date" });
      expect(await refusal({ people: [leaver] })).toMatchObject({
        code: "crowdin_request_failed",
        message: expect.stringContaining("Unknown assignee"),
      });
      const made = async () =>
        (await readProject(token, project.id)).tasks.filter(
          ({ title }) => title === "Translate the menu",
        );
      expect(await made()).toEqual([]);

      // Crowdin refuses the third language, after two people already have their task.
      const failed = await run({ ...body, languages: ["fr", "de", "it"] });
      expect(failed.status).toBe("failed");
      const tasks = await made();
      expect(tasks).toMatchObject([
        { targetLanguageId: "fr", type: 0, assignees: [{ id: ana.id }] },
        { targetLanguageId: "de", type: 0, assignees: [{ id: ana.id }] },
      ]);
      expect(failed.steps.tasks).toMatchObject([
        {
          error: {
            code: "crowdin_request_failed",
            message: expect.stringContaining(
              `Tasks ${tasks.map((task) => task.id).join(", ")} were created before the failure.`,
            ),
          },
        },
      ]);

      // Running it again would make them twice, so the person first has to say that is fine.
      const retry = `${id}/runs/${failed.runId}/retry`;
      expect(await workflowRequest(page, native, "POST", retry, {})).toMatchObject({
        status: 400,
        body: { error: "retry_acknowledgement_required" },
      });
      expect(await made()).toHaveLength(2);
      const projects = await readCrowdinProjects(token);
      await loadCrowdinAccount(token, {
        projects: projects.map((item) =>
          item.id === project.id ? { ...item, targetLanguageIds: [...LANGUAGES, "it"] } : item,
        ),
        glossaries: [],
      });
      expect(
        await workflowRequest(page, native, "POST", retry, {
          acknowledgePossibleDuplication: true,
        }),
      ).toMatchObject({ status: 202 });
      await vi.waitFor(async () => {
        const runs = await readWorkflowRuns(id);
        expect(runs.find((item) => item.id === failed.runId)).toMatchObject({
          status: "succeeded",
        });
      }, BACKGROUND_WORK);
      expect((await made()).map((task) => task.targetLanguageId).sort()).toEqual([
        "de",
        "de",
        "fr",
        "fr",
        "it",
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
