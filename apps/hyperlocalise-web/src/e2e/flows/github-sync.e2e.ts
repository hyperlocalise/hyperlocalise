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
 * HL-1283: a push to a connected GitHub repository sends its source file to the project, and
 * brings approved translations back in a pull request. docker/github-mock-e2e stands in for
 * GitHub. Each test makes its own GitHub organization there.
 */

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { doneMarkMessages } from "@/components/ui/done-mark.messages";
import { githubIntegrationRowMessages } from "@/packages/integrations/connecting-repositories/github-integration-row.messages";
import { integrationRowMessages } from "@/packages/integrations/browsing-integrations/integration-row.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { waitForDone } from "../helpers/done-mark";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  readTranslations,
  saveDraft,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import {
  connectGithub,
  createGithubRepository,
  enableGithubRepository,
  githubRow,
  mergeGithubPullRequest,
  pushAnswer,
  pushToGithub,
  readGithubFiles,
  readGithubPullRequests,
  readGithubSyncRuns,
  redeliverGithubEvent,
  sendForgedGithubEvent,
  setUpGithubSync,
  setUpGithubValidation,
  waitForGithubSync,
  waitForGithubValidation,
  type GithubRepository,
} from "../helpers/github-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds } from "../helpers/library-fixture";
import { openIntegrations } from "../helpers/pipes-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
const TEST_TIMEOUT_MS = 900_000;
const SOURCE_PATH = "locales/en-US.json";
const TRANSLATION_PATH = "locales/fr-FR.json";
const I18N_CONFIG = `locales:
  source: en-US
  targets: [fr-FR]
buckets:
  ui:
    files:
      - from: locales/{{source}}.json
        to: locales/[locale].json
llm:
  profiles:
    default:
      provider: openai
      model: gpt-5.2
      prompt: Translate from {{source}} to {{target}}.
`;

function jsonFile(strings: Record<string, string>) {
  return `${JSON.stringify(strings, null, 2)}\n`;
}

/** A repository with an i18n config, connected to a new project in a new workspace. */
async function provisionSyncedRepository() {
  const page = getE2ePage();
  const admin = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(admin, "GitHub sync E2E");
  const repository = await createGithubRepository({
    "i18n.yml": I18N_CONFIG,
    [SOURCE_PATH]: jsonFile({ greeting: "Hi" }),
    "README.md": "# Shop\n",
  });
  await connectGithub(page, admin, repository);
  await enableGithubRepository(page, repository);
  await setUpGithubSync(page, project.projectName);
  return { page, admin, project, repository };
}

/** The project's strings, by key, with the file and the commit they came from. */
async function readStrings(projectId: string) {
  return db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      sourcePath: schema.repositorySourceFileVersions.sourcePath,
      commitSha: schema.repositorySourceFileVersions.commitSha,
    })
    .from(schema.projectTranslationKeys)
    .innerJoin(
      schema.repositorySourceFileVersions,
      eq(
        schema.repositorySourceFileVersions.repositorySourceFileId,
        schema.projectTranslationKeys.repositorySourceFileId,
      ),
    )
    .where(eq(schema.projectTranslationKeys.projectId, projectId))
    .orderBy(schema.projectTranslationKeys.key);
}

/** A push that changes no source file, which still starts a run. */
async function pushReadme(repository: GithubRepository, text: string) {
  const { deliveries } = await pushToGithub(repository, { "README.md": `# ${text}\n` });
  return waitForGithubSync(deliveries[0]);
}

describe("GitHub sync", () => {
  useE2eBrowser();

  // @journey connect.github
  it(
    "takes in a pushed source file and opens a pull request with its approved translations",
    async () => {
      const { page, project, repository } = await provisionSyncedRepository();

      // The project gets the pushed file. Nothing is approved, so nothing goes back.
      const pushed = await pushToGithub(repository, {
        [SOURCE_PATH]: jsonFile({ farewell: "See you soon", greeting: "Welcome to the shop" }),
      });
      await expect(waitForGithubSync(pushed.deliveries[0])).resolves.toMatchObject({
        status: "succeeded",
        skipReason: null,
        summary: {
          pushSource: { status: "succeeded", counts: { uploaded: 1 } },
          pullTranslations: { status: "skipped", skipReason: "no_translation_exports_available" },
        },
      });
      const file = { sourcePath: SOURCE_PATH, commitSha: pushed.commit };
      await vi.waitFor(async () => {
        await expect(readStrings(project.projectId)).resolves.toEqual([
          { key: "farewell", sourceText: "See you soon", ...file },
          { key: "greeting", sourceText: "Welcome to the shop", ...file },
        ]);
      }, BACKGROUND_WORK);
      await expect(readGithubPullRequests(repository)).resolves.toEqual([]);

      // One string is approved and the other is only a draft.
      await openContentEditor(page, project, SOURCE_PATH);
      const greeting = editorRow(page, "Welcome to the shop");
      await saveDraft(page, editorRow(page, "See you soon"), "À bientôt");
      await typeTranslation(page, greeting, "Bienvenue à la boutique");
      await approveTranslation(greeting);
      await vi.waitFor(async () => {
        await expect(readTranslations(project.projectId)).resolves.toEqual({
          farewell: { text: "À bientôt", status: "draft" },
          greeting: { text: "Bienvenue à la boutique", status: "approved" },
        });
      }, SAVED);

      // The next push brings the approved one back. The draft keeps its source text.
      await expect(pushReadme(repository, "Harbour shop")).resolves.toMatchObject({
        status: "succeeded",
        skipReason: null,
        summary: {
          pushSource: { status: "skipped", skipReason: "no_relevant_source_file_changes" },
          pullTranslations: { status: "succeeded", pullRequestNumber: 1 },
        },
      });
      const [pullRequest, ...others] = await readGithubPullRequests(repository);
      expect(others).toEqual([]);
      expect(pullRequest).toMatchObject({
        number: 1,
        state: "open",
        base: "main",
        author: "hyperlocalise-e2e[bot]",
      });
      const main = await readGithubFiles(repository);
      expect(Object.keys(main).sort()).toEqual(["README.md", "i18n.yml", SOURCE_PATH].sort());
      const { [TRANSLATION_PATH]: translated, ...unchanged } = await readGithubFiles(
        repository,
        pullRequest!.head,
      );
      expect(JSON.parse(translated!)).toEqual({
        farewell: "See you soon",
        greeting: "Bienvenue à la boutique",
      });
      expect(unchanged).toEqual(main);

      // A later approval goes into the same pull request.
      await openContentEditor(page, project, SOURCE_PATH);
      const farewell = editorRow(page, "See you soon");
      await approveTranslation(farewell);
      await vi.waitFor(async () => {
        await expect(readTranslations(project.projectId)).resolves.toMatchObject({
          farewell: { text: "À bientôt", status: "approved" },
        });
      }, SAVED);
      await pushReadme(repository, "Harbour gift shop");
      await expect(readGithubPullRequests(repository)).resolves.toEqual([
        expect.objectContaining({ number: 1, state: "open", head: pullRequest!.head }),
      ]);
      const updated = await readGithubFiles(repository, pullRequest!.head);
      expect(JSON.parse(updated[TRANSLATION_PATH]!)).toEqual({
        farewell: "À bientôt",
        greeting: "Bienvenue à la boutique",
      });

      // Merging is a push too. The repository now has every translation, so no other one opens.
      const merged = await mergeGithubPullRequest(repository, 1);
      await expect(waitForGithubSync(merged.deliveries[0])).resolves.toMatchObject({
        status: "skipped",
        skipReason: "no_repository_changes",
      });
      await expect(readGithubPullRequests(repository)).resolves.toEqual([
        expect.objectContaining({ number: 1, state: "closed", merged: true }),
      ]);
      expect((await readGithubFiles(repository))[TRANSLATION_PATH]).toBe(updated[TRANSLATION_PATH]);
      // The translation file came from the project, so it is not taken in as a source file.
      const paths = (await readStrings(project.projectId)).map(({ sourcePath }) => sourcePath);
      expect(new Set(paths)).toEqual(new Set([SOURCE_PATH]));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.github.once
  it(
    "starts one run for a push, and none for a forged push, another branch or a removed app",
    async () => {
      const { page, admin, project, repository } = await provisionSyncedRepository();
      const { organizationId } = await localIds(admin);

      // A branch that is not in the settings.
      const other = await pushToGithub(
        repository,
        { [SOURCE_PATH]: jsonFile({ greeting: "Good night" }) },
        "redesign",
      );
      expect(pushAnswer(other.deliveries[0])).toMatchObject({
        automation: { outcome: "skipped", skipReason: "branch_not_configured" },
      });
      await expect(readGithubSyncRuns(repository, "redesign")).resolves.toEqual([
        expect.objectContaining({ status: "skipped", commitAfter: other.commit }),
      ]);

      const pushed = await pushToGithub(repository, {
        [SOURCE_PATH]: jsonFile({ greeting: "Good morning" }),
      });
      const [delivery] = pushed.deliveries;
      await waitForGithubSync(delivery);

      // GitHub can send an event twice. The second one leads to the same run.
      const { automation } = pushAnswer(delivery);
      const again = await redeliverGithubEvent(delivery!);
      expect(pushAnswer(again).automation?.jobId).toBe(automation!.jobId);

      // The same push for another commit, signed with the wrong secret.
      const forged = {
        ...delivery!,
        body: delivery!.body.replaceAll(pushed.commit, "f".repeat(40)),
      };
      expect(forged.body).not.toBe(delivery!.body);
      const refused = await sendForgedGithubEvent(forged, delivery!.signature);
      expect(refused.status).toBe(401);
      await expect(refused.json()).resolves.toEqual({ error: "invalid_signature" });

      await expect(readGithubSyncRuns(repository, "main")).resolves.toEqual([
        expect.objectContaining({ id: automation!.jobId, commitAfter: pushed.commit }),
      ]);
      // Only the push to main reached the project.
      await vi.waitFor(async () => {
        await expect(readStrings(project.projectId)).resolves.toEqual([
          expect.objectContaining({ sourceText: "Good morning", commitSha: pushed.commit }),
        ]);
      }, BACKGROUND_WORK);

      // Disconnecting takes the app out of the GitHub organization, which then sends no events.
      await openIntegrations(page, admin);
      const { row, connect } = githubRow(page);
      await row
        .getByRole("button", { name: uiText(integrationRowMessages.manage) })
        .click({ timeout: UI_TIMEOUT_MS });
      await row
        .getByRole("button", { name: uiText(githubIntegrationRowMessages.disconnect), exact: true })
        .click({ timeout: UI_TIMEOUT_MS });
      await waitForDone(page, doneMarkMessages.disconnected);
      await connect.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expect(
        db
          .select({ id: schema.githubInstallations.id })
          .from(schema.githubInstallations)
          .where(eq(schema.githubInstallations.organizationId, organizationId)),
      ).resolves.toEqual([]);
      const after = await pushToGithub(repository, {
        [SOURCE_PATH]: jsonFile({ greeting: "Good evening" }),
      });
      expect(after.deliveries).toEqual([]);

      // An event that was already on its way is ignored.
      const late = await redeliverGithubEvent(delivery!);
      expect(pushAnswer(late)).toMatchObject({ ignored: true });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.github.check
  it(
    "checks the files of a repository's first commit, and the translation that corrects them",
    async () => {
      const page = getE2ePage();
      const admin = await loginAsAdmin(page);
      // The first commit's translation lost its placeholder.
      const repository = await createGithubRepository({
        "i18n.yml": I18N_CONFIG,
        [SOURCE_PATH]: jsonFile({ greeting: "Welcome back, {name}" }),
        [TRANSLATION_PATH]: jsonFile({ greeting: "Bon retour" }),
      });
      await connectGithub(page, admin, repository);
      await enableGithubRepository(page, repository);
      await setUpGithubValidation(page, ["release"]);

      // A new branch, so every commit on it is checked, from the first one.
      const pushed = await pushToGithub(
        repository,
        { [TRANSLATION_PATH]: jsonFile({ greeting: "Bon retour, {name}" }) },
        "release",
      );

      const { commits, ...run } = await waitForGithubValidation(pushed.deliveries[0]);
      expect(run).toEqual({ status: "failed", lastError: "localization_validation_failed" });
      expect(commits).toEqual([
        {
          commitSha: expect.any(String),
          parentCommitSha: null,
          status: "failed",
          skipReason: null,
          changedPaths: [SOURCE_PATH, TRANSLATION_PATH],
          report: expect.objectContaining({
            findings: [
              expect.objectContaining({
                type: "placeholder_mismatch",
                severity: "error",
                locale: "fr-FR",
                key: "greeting",
              }),
            ],
          }),
        },
        {
          commitSha: pushed.commit,
          parentCommitSha: commits[0]!.commitSha,
          status: "passed",
          skipReason: null,
          changedPaths: [TRANSLATION_PATH],
          // The sandbox's `hl` 1.21.0 writes null for an empty list of findings (HL-2418).
          report: expect.objectContaining({ summary: expect.objectContaining({ total: 0 }) }),
        },
      ]);
    },
    TEST_TIMEOUT_MS,
  );
});
