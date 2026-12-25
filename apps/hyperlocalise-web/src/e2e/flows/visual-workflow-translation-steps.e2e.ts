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
 * The steps of a visual workflow that do localization work: which languages they translate into,
 * the people's tasks they make and change, the files they read and write, and what they put in a
 * connected repository. Steps that wait for a job are in visual-workflow-jobs.e2e.ts.
 */
import { and, eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it } from "vite-plus/test";

import { visualWorkflowEditorMessages as messages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/visual-workflow-editor.messages";
import { workWhatMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/visual-workflow-editor/work-what.messages";
import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { db, schema } from "@/lib/database/client";

import { e2eUrl } from "../constants";
import { getE2ePage, loginAsAdmin, openDialog, useE2eBrowser } from "../fixtures/browser";
import {
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  seedSourceFile,
} from "../helpers/content-editor-fixture";
import { waitForDone } from "../helpers/done-mark";
import { openPanel } from "../helpers/editor-actions";
import { runSync } from "../helpers/content-sync-fixture";
import { addSourceFile, signInToNewWorkspace } from "../helpers/file-job-fixture";
import {
  connectGithub,
  createGithubRepository,
  enableGithubRepository,
  pushToGithub,
  readGithubPullRequests,
} from "../helpers/github-fixture";
import { provisionGitLabSync, readGitLabFiles, readGitLabProject } from "../helpers/gitlab-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { addTeammate, readChain, switchTo } from "../helpers/job-template-fixture";
import { publicApiRequest } from "../helpers/public-api";
import { uiPattern, uiText } from "../helpers/ui-text";
import {
  openWorkflowEditor,
  outputOf,
  readStepRuns,
  readStepStatuses,
  readWebhookUrl,
  recordStep,
  seedPublishedWorkflow,
  sendWebhook,
  waitForWorkflowRuns,
  workflowDefinition,
  type WorkflowEdge,
  type WorkflowNode,
} from "../helpers/visual-workflow-fixture";
import { saveWorkflow, selectStep } from "../helpers/workflow-editor";

const TEST_TIMEOUT_MS = 300_000;
const MAX_FILE_BYTES = 5 * 1024 * 1024;
const WEBHOOK: WorkflowNode = { id: "trigger", type: "trigger.webhook" };
/** Every string without a translation, in every file and language of the project. */
const WHOLE_PROJECT = {
  files: { mode: "project" },
  languages: { mode: "project" },
  strings: { state: "untranslated" },
};

/** Publishes a workflow that a webhook starts. Returns its id and what runs it with a body. */
async function publishWorkflow(
  page: Page,
  project: NativeProjectFixture,
  name: string,
  nodes: WorkflowNode[],
  edges: WorkflowEdge[],
) {
  const id = await seedPublishedWorkflow(
    page,
    project,
    workflowDefinition(name, [WEBHOOK, ...nodes], edges),
  );
  const url = await readWebhookUrl(page, project, id);
  let runs = 0;
  const run = async (body: Record<string, unknown> = {}) => {
    expect(await sendWebhook(url, JSON.stringify(body))).toMatchObject({ status: 202 });
    runs += 1;
    const { id: runId, status, error } = await waitForWorkflowRuns(id, runs);
    return { runId, status, error, steps: await readStepRuns(runId) };
  };
  return { id, run };
}

/** Calls the API behind the Language groups dialog as the person signed in on this page. */
async function languageGroupRequest(
  page: Page,
  project: NativeProjectFixture,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  path = "",
  data?: Record<string, unknown>,
) {
  const response = await page.request.fetch(
    e2eUrl(`/api/orgs/${project.organizationSlug}/language-groups${path}`),
    { method, data },
  );
  const text = await response.text();
  return {
    status: response.status(),
    body: (text ? JSON.parse(text) : {}) as Record<string, unknown>,
  };
}

/** Opens a step's choice of languages, and picks a kind of choice. */
async function chooseLanguages(page: Page, option: keyof typeof workWhatMessages) {
  await page.getByRole("button", { name: uiPattern(workWhatMessages.changeLanguages) }).click();
  const choice = page.getByRole("dialog", {
    name: uiText(workWhatMessages.languagesTitle),
    exact: true,
  });
  await choice.getByRole("radio", { name: uiText(workWhatMessages[option]), exact: true }).click();
  return choice;
}

/** The languages the AI translation jobs of a project were made for, oldest job first. */
async function readTranslatedLanguages(projectId: string) {
  const jobs = await db
    .select({ input: schema.jobs.inputPayload })
    .from(schema.jobs)
    .where(and(eq(schema.jobs.projectId, projectId), eq(schema.jobs.kind, "translation")))
    .orderBy(schema.jobs.createdAt);
  return jobs.map(({ input }) => (input as { targetLocales: string[] }).targetLocales.toSorted());
}

function download(secret: string, fileId: unknown) {
  return publicApiRequest(secret, `/v1/files/${String(fileId)}/download`);
}

/** A workspace with one file, and the browser signed in as its admin. */
async function provisionFile(input: Parameters<typeof addSourceFile>[1]) {
  const workspace = await signInToNewWorkspace();
  const file = await addSourceFile(workspace, input);
  return { page: getE2ePage(), file };
}

describe("the localization steps of a visual workflow", () => {
  useE2eBrowser();

  // @journey flow.languages
  it(
    "translates into the languages of a group, and into its new languages once it changes",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Language groups E2E", {
        targetLocales: ["de-DE", "fr-FR", "ja-JP"],
      });
      await seedSourceFile(project, "locales/checkout.json", [
        { key: "pay", sourceText: "Pay now" },
      ]);
      const { id, run } = await publishWorkflow(
        page,
        project,
        "Translate tier 1",
        [
          {
            id: "translate",
            type: "action.machine_translate",
            config: { projectId: project.projectId, scope: WHOLE_PROJECT },
          },
        ],
        [["trigger", "translate"]],
      );

      // The group is made from the step that will use it.
      await openWorkflowEditor(page, project.organizationSlug, id);
      await selectStep(page, "translate");
      let choice = await chooseLanguages(page, "languagesGroupOption");
      const groups = await openDialog(
        page,
        choice.getByRole("button", { name: uiText(workWhatMessages.manageGroups), exact: true }),
        uiText(workWhatMessages.groupsDialogTitle),
      );
      const nameBox = groups.getByRole("textbox", {
        name: uiText(workWhatMessages.groupName),
        exact: true,
      });
      const localesBox = groups.getByRole("textbox", {
        name: uiText(workWhatMessages.groupLocales),
        exact: true,
      });
      const create = groups.getByRole("button", {
        name: uiText(workWhatMessages.groupCreate),
        exact: true,
      });
      // A group without languages is refused.
      await nameBox.fill("Tier 1");
      await create.click();
      await groups.getByText(uiText(workWhatMessages.groupNeedsLanguages)).waitFor();
      // The project has no Spanish, so the step leaves it out.
      await localesBox.fill("fr-FR, es-ES");
      await create.click();
      await groups
        .getByRole("button", {
          name: uiText(workWhatMessages.groupEdit, { name: "Tier 1" }),
          exact: true,
        })
        .waitFor();
      await groups
        .getByRole("button", { name: uiText(workWhatMessages.groupDone), exact: true })
        .click();
      choice = await chooseLanguages(page, "languagesGroupOption");
      await choice
        .getByRole("combobox", { name: uiText(workWhatMessages.groupSelect), exact: true })
        .click();
      await page.getByRole("option", { name: /^Tier 1/ }).click();
      await page.keyboard.press("Escape");
      // The workflow is active, so saving publishes it too.
      await saveWorkflow(page);
      await waitForDone(page, doneMarkMessages.saved);

      expect((await run()).status).toBe("succeeded");
      expect(await readTranslatedLanguages(project.projectId)).toEqual([["fr-FR"]]);

      // Nobody saves the workflow again: the next run reads the group as it is then.
      const { body } = await languageGroupRequest(page, project, "GET");
      const [group] = body.languageGroups as { id: string }[];
      const changed = await languageGroupRequest(page, project, "PATCH", `/${group!.id}`, {
        locales: ["ja-JP", "de-DE"],
      });
      expect(changed.status, JSON.stringify(changed.body)).toBe(200);
      expect((await run()).status).toBe("succeeded");
      expect((await readTranslatedLanguages(project.projectId)).at(-1)).toEqual(["de-DE", "ja-JP"]);

      // A deleted group stops the step, and does not turn into every language.
      expect((await languageGroupRequest(page, project, "DELETE", `/${group!.id}`)).status).toBe(
        204,
      );
      const jobs = (await readTranslatedLanguages(project.projectId)).length;
      const { status, steps } = await run();
      expect(status).toBe("failed");
      expect(steps.translate!.at(-1)).toMatchObject({
        status: "failed",
        error: { code: "language_group_not_found" },
      });
      expect(await readTranslatedLanguages(project.projectId)).toHaveLength(jobs);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.languages
  it(
    "lets only a workspace admin change language groups, and shows them to everyone",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Language group roles E2E");
      const created = await languageGroupRequest(page, project, "POST", "", {
        name: "Nordics",
        locales: ["sv-SE", "da-DK"],
      });
      expect(created.status, JSON.stringify(created.body)).toBe(201);
      const { id } = created.body.languageGroup as { id: string };
      // Names are unique, and a group has at least one language.
      expect(
        await languageGroupRequest(page, project, "POST", "", {
          name: "Nordics",
          locales: ["nb-NO"],
        }),
      ).toMatchObject({ status: 409, body: { error: "language_group_name_taken" } });
      expect(
        await languageGroupRequest(page, project, "PATCH", `/${id}`, { locales: [] }),
      ).toMatchObject({ status: 400 });

      const translator = await addTeammate(owner, project.organizationId, "translator", {
        firstName: "Tove",
        lastName: "Lind",
      });
      await switchTo(page, translator);
      expect(await languageGroupRequest(page, project, "GET")).toMatchObject({
        status: 200,
        body: { languageGroups: [{ id, name: "Nordics" }] },
      });
      for (const [method, path, data] of [
        ["POST", "", { name: "Mine", locales: ["fi-FI"] }],
        ["PATCH", `/${id}`, { name: "Mine" }],
        ["DELETE", `/${id}`, undefined],
      ] as const) {
        const refused = await languageGroupRequest(page, project, method, path, data);
        expect(refused.status, `${method} ${JSON.stringify(refused.body)}`).toBe(403);
      }
      const groups = await db
        .select({
          name: schema.workspaceLanguageGroups.name,
          locales: schema.workspaceLanguageGroups.locales,
        })
        .from(schema.workspaceLanguageGroups)
        .where(eq(schema.workspaceLanguageGroups.organizationId, project.organizationId));
      expect(groups).toEqual([{ name: "Nordics", locales: ["sv-SE", "da-DK"] }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.people
  it(
    "gives a job template's steps to its people, changes a task, and stops once one has left",
    async () => {
      const { page, file } = await provisionFile({ strings: { pay: "Pay now" } });
      const { project, organizationId, projectId } = file;
      const [ines, noor, omar] = await Promise.all(
        (
          [
            ["Ines", "Moreau"],
            ["Noor", "Haddad"],
            ["Omar", "Silva"],
          ] as const
        ).map(([firstName, lastName]) =>
          addTeammate(file.identity, organizationId, "translator", { firstName, lastName }),
        ),
      );
      const direct = (person: typeof ines) => ({
        mode: "direct" as const,
        workosUserId: person!.identity.workosUserId,
      });
      const [template] = await db
        .insert(schema.jobTemplates)
        .values({
          organizationId,
          name: "Post-edit and proofread",
          steps: [
            { id: "pe", step: "post_edit", assignment: direct(ines) },
            { id: "proofread", step: "proofread", assignment: direct(noor) },
          ],
        })
        .returning({ id: schema.jobTemplates.id });
      const { run } = await publishWorkflow(
        page,
        project,
        "Hand over to linguists",
        [
          {
            id: "apply",
            type: "action.apply_job_template",
            config: {
              templateId: template!.id,
              projectId,
              sourceFileId: "{{ trigger.body.file }}",
              targetLocales: "fr-FR",
            },
          },
          {
            id: "update",
            type: "action.update_job",
            config: {
              assigneeWorkosUserId: "{{ trigger.body.person }}",
              dueAt: "{{ trigger.body.dueAt }}",
            },
            inputs: { jobId: outputOf("apply", "firstJobIds", "0") },
          },
        ],
        [
          ["trigger", "apply"],
          ["apply", "update"],
        ],
      );

      const dueAt = "2031-03-05T17:00:00.000Z";
      const body = { file: file.fileId, person: omar!.identity.workosUserId, dueAt };
      const { status, steps } = await run(body);
      expect(status, JSON.stringify(steps)).toBe("succeeded");
      const chain = await readChain(projectId);
      expect(steps.apply).toMatchObject([
        { output: { jobCount: 2, chains: [{ jobIds: chain.map(({ id }) => id) }] } },
      ]);
      // The template named Ines for the first task. The next step gave it to Omar.
      expect(chain).toMatchObject([
        { kind: "proofread", ownerUserId: omar!.userId },
        { kind: "proofread", ownerUserId: noor!.userId, afterJobId: chain[0]!.id },
      ]);
      const due = await db
        .select({ id: schema.jobs.id, dueAt: schema.jobs.dueAt })
        .from(schema.jobs)
        .where(eq(schema.jobs.projectId, projectId));
      expect(Object.fromEntries(due.map((job) => [job.id, job.dueAt?.toISOString()]))).toEqual({
        [chain[0]!.id]: dueAt,
        [chain[1]!.id]: undefined,
      });

      // Noor leaves the workspace, and the template still names them.
      await db
        .delete(schema.organizationMemberships)
        .where(
          and(
            eq(schema.organizationMemberships.organizationId, organizationId),
            eq(schema.organizationMemberships.userId, noor!.userId),
          ),
        );
      const second = await run(body);
      expect(second.status).toBe("failed");
      expect(second.steps.apply!.at(-1)).toMatchObject({
        status: "failed",
        error: { code: "assignee_not_found", details: { stepId: "proofread" } },
      });
      expect(second.steps.update?.at(-1)?.status).not.toBe("succeeded");
      // Neither task of the template was made.
      expect(await readChain(projectId)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.data
  it(
    "reads a file, saves it in another format and saves a new one, and refuses more than 5 MB",
    async () => {
      const strings = { "checkout.pay": "Pay now", "checkout.total": "Total: {amount}" };
      const { page, file } = await provisionFile({ strings });
      const { run } = await publishWorkflow(
        page,
        file.project,
        "Convert files",
        [
          { id: "read", type: "action.file_read", config: { fileId: "{{ trigger.body.file }}" } },
          recordStep("tooLarge", { reason: "{{ nodes.read.error.code }}" }),
          {
            id: "convert",
            type: "action.file_convert",
            config: {
              fileId: "{{ trigger.body.file }}",
              targetFormat: "yaml",
              filename: "checkout.yaml",
            },
          },
          {
            id: "write",
            type: "action.file_write",
            config: {
              filename: "copy-of-{{ nodes.read.filename }}",
              contentType: "application/json",
              locale: "fr-FR",
            },
            inputs: { content: outputOf("read", "content") },
          },
        ],
        [
          ["trigger", "read"],
          ["read", "convert"],
          ["read", "tooLarge", "error"],
          ["convert", "write"],
        ],
      );

      const { status, steps } = await run({ file: file.fileId });
      expect(status, JSON.stringify(steps)).toBe("succeeded");
      expect(steps.read).toMatchObject([
        { output: { filename: "messages.json", content: JSON.stringify(strings) } },
      ]);
      const converted = await download(file.secret, steps.convert![0]!.output.fileId);
      expect(converted.status).toBe(200);
      const yaml = await converted.text();
      expect(yaml).toContain("checkout.pay: Pay now");
      expect(yaml).toMatch(/checkout\.total: ["']?Total: \{amount\}["']?/);
      const copy = await download(file.secret, steps.write![0]!.output.fileId);
      expect(copy.status).toBe(200);
      expect(await copy.text()).toBe(JSON.stringify(strings));
      expect(steps.write![0]!.output).toMatchObject({
        filename: "copy-of-messages.json",
        locale: "fr-FR",
      });

      const large = await addSourceFile(file, {
        strings: { legal: "a" },
        content: JSON.stringify({ legal: "a" }) + " ".repeat(MAX_FILE_BYTES),
      });
      const refused = await run({ file: large.fileId });
      // The file goes out of the step's error port, so the workflow decides what to do with it.
      expect(refused.status).toBe("succeeded");
      expect(refused.steps.tooLarge).toMatchObject([{ output: { reason: "file_too_large" } }]);
      expect(await readStepStatuses(refused.runId)).toMatchObject({
        convert: "skipped",
        write: "skipped",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.deliver
  it(
    "opens one pull request for a branch, and uses it again while it is open",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(owner, "Pull request step E2E");
      const repository = await createGithubRepository({ "en.json": '{"pay":"Pay now"}' });
      await connectGithub(page, owner, repository);
      await enableGithubRepository(page, repository);
      const { commit } = await pushToGithub(
        repository,
        { "fr.json": '{"pay":"Payer"}' },
        "translations",
      );
      const [installation] = await db
        .select({ id: schema.githubInstallations.githubInstallationId })
        .from(schema.githubInstallations)
        .where(eq(schema.githubInstallations.organizationId, project.organizationId));
      const { run } = await publishWorkflow(
        page,
        project,
        "Propose translations",
        [
          {
            id: "propose",
            type: "action.create_pull_request",
            config: {
              provider: "github",
              connectionId: installation!.id,
              repositoryId: repository.id,
              repositoryFullName: repository.fullName,
              headRef: "{{ trigger.body.branch }}",
              baseRef: "main",
              changeReference: commit,
              title: "Translations for {{ trigger.body.release }}",
              description: "French is ready.",
            },
          },
        ],
        [["trigger", "propose"]],
      );

      const body = { branch: "translations", release: "June" };
      const first = await run(body);
      expect(first.status, JSON.stringify(first.steps)).toBe("succeeded");
      expect(first.steps.propose).toMatchObject([
        { output: { number: 1, state: "open", existing: false } },
      ]);
      const opened = {
        number: 1,
        title: "Translations for June",
        body: "French is ready.",
        state: "open",
        head: "translations",
        base: "main",
      };
      expect(await readGithubPullRequests(repository)).toMatchObject([opened]);

      const second = await run({ ...body, release: "July" });
      expect(second.status, JSON.stringify(second.steps)).toBe("succeeded");
      expect(second.steps.propose).toMatchObject([{ output: { number: 1, existing: true } }]);
      const pullRequests = await readGithubPullRequests(repository);
      expect(pullRequests).toHaveLength(1);
      expect(pullRequests).toMatchObject([opened]);

      const missing = await run({ ...body, branch: "never-pushed" });
      expect(missing.status).toBe("failed");
      expect(missing.steps.propose!.at(-1)).toMatchObject({
        error: { code: "pull_request_invalid" },
      });
      expect(await readGithubPullRequests(repository)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.deliver
  it(
    "puts approved translations in a merge request, updates it, and opens none without them",
    async () => {
      const world = await provisionGitLabSync(getE2ePage(), {
        "locales/en-US.json": JSON.stringify({ pay: "Pay now", total: "Total" }),
      });
      const { page, project, gitlab } = world;
      expect(await runSync(world)).toMatchObject({ status: "succeeded" });
      const { id: gitlabProjectId } = await readGitLabProject(gitlab);
      const { run } = await publishWorkflow(
        page,
        project,
        "Deliver to the repository",
        [
          {
            id: "sync",
            type: "action.content_sync",
            config: {
              projectId: project.projectId,
              provider: "gitlab",
              connectionId: String(gitlabProjectId),
              resourceKey: gitlab.projectPath,
              providerFolder: "locales",
              projectFolder: `gitlab/${gitlab.projectPath}`,
              pathTemplate: "{{locale}}.json",
            },
          },
          recordStep("report", { written: "{{ nodes.sync.pushed.written }}" }),
        ],
        [
          ["trigger", "sync"],
          ["sync", "report"],
        ],
      );
      const keys = await db
        .select({ id: schema.projectTranslationKeys.id, key: schema.projectTranslationKeys.key })
        .from(schema.projectTranslationKeys)
        .where(eq(schema.projectTranslationKeys.projectId, project.projectId));
      expect(keys.map(({ key }) => key).toSorted()).toEqual(["pay", "total"]);
      const save = async (key: string, text: string, status: "needs_review" | "approved") => {
        await db.insert(schema.projectTranslations).values({
          organizationId: project.organizationId,
          projectId: project.projectId,
          translationKeyId: keys.find((entry) => entry.key === key)!.id,
          targetLocale: "fr-FR",
          text,
          status,
        });
      };

      // A translation nobody approved is not delivered.
      await save("total", "Total (brouillon)", "needs_review");
      const nothing = await run();
      expect(nothing.status, JSON.stringify(nothing.steps)).toBe("succeeded");
      expect(nothing.steps.report).toMatchObject([{ output: { written: "0" } }]);
      expect((await readGitLabProject(gitlab)).mergeRequests).toEqual([]);

      await save("pay", "Payer", "approved");
      const first = await run();
      expect(first.status, JSON.stringify(first.steps)).toBe("succeeded");
      const [mergeRequest, ...others] = (await readGitLabProject(gitlab)).mergeRequests;
      expect(others).toEqual([]);
      expect(mergeRequest).toMatchObject({ iid: 1, state: "opened", target_branch: "main" });
      expect(first.steps.sync).toMatchObject([
        { output: { pushed: { written: 1, pullRequestUrl: mergeRequest!.web_url } } },
      ]);
      const delivered = async () =>
        JSON.parse(
          (await readGitLabFiles(gitlab, mergeRequest!.source_branch))["locales/fr-FR.json"]!,
        );
      expect(await delivered()).toEqual({ pay: "Payer" });
      expect(await readGitLabFiles(gitlab)).not.toHaveProperty(["locales/fr-FR.json"]);

      await db
        .update(schema.projectTranslations)
        .set({ text: "Total", status: "approved" })
        .where(
          eq(
            schema.projectTranslations.translationKeyId,
            keys.find(({ key }) => key === "total")!.id,
          ),
        );
      expect((await run()).status).toBe("succeeded");
      const { mergeRequests } = await readGitLabProject(gitlab);
      expect(mergeRequests).toMatchObject([{ iid: 1, state: "opened" }]);
      expect(mergeRequests).toHaveLength(1);
      expect(await delivered()).toEqual({ pay: "Payer", total: "Total" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.context
  it(
    "looks up what strings are for in the repository, and the editor shows the note",
    async () => {
      const page = getE2ePage();
      const owner = await loginAsAdmin(page);
      const { project, file } = await provisionEditorFixture(owner, [
        { key: "checkout.pay", sourceText: "Pay now" },
        { key: "checkout.old", sourceText: "Pay later" },
      ]);
      const repository = await createGithubRepository({
        "src/checkout.tsx": 'export const pay = "Pay now";\n',
      });
      await connectGithub(page, owner, repository);
      await enableGithubRepository(page, repository);
      const { run } = await publishWorkflow(
        page,
        project,
        "Explain new strings",
        [
          {
            id: "explain",
            type: "action.find_string_context",
            config: {
              projectId: project.projectId,
              sourcePath: "{{ trigger.body.path }}",
              branchName: "",
              repositoryFullName: `github:${repository.fullName}`,
            },
          },
        ],
        [["trigger", "explain"]],
      );

      const { status, steps } = await run({ path: file.sourcePath });
      expect(status, JSON.stringify(steps)).toBe("succeeded");
      expect(steps.explain!.at(-1)!.output).toMatchObject({
        foundCount: 1,
        notFoundCount: 1,
        skippedCount: 0,
        foundKeys: ["checkout.pay"],
      });
      // A string that has its note is not looked up again.
      const again = await run({ path: file.sourcePath });
      expect(again.steps.explain!.at(-1)!.output).toMatchObject({ foundCount: 0, skippedCount: 1 });

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, "Pay now"));
      await openPanel(page, "key");
      await page
        .getByText("src/checkout.tsx:1", { exact: true })
        .first()
        .waitFor({ state: "visible", timeout: 30_000 });
    },
    TEST_TIMEOUT_MS,
  );
});
