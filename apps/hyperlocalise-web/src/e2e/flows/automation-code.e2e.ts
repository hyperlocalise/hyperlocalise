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
 * The ready-made automations for developers, on a repository in GitHub: a review of the day's changes
 * and a summary of them, both posted to Slack, and a review of each pull request, as a comment on it.
 * docker/ai-mock-e2e plays the reviewer: it reads the changes with Git, and finds the added texts that
 * have an unclosed `{`.
 */
import { describe, expect, it, vi } from "vite-plus/test";

import { slackChannelFieldMessages } from "@/packages/automations/choosing-channels/slack-channel-field.messages";
import { automationDetailPageContentMessages as detailMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/automations/_components/automation-detail-page-content.messages";
import { automationEditorMessages as formMessages } from "@/packages/automations/setting-up-automations/automation-editor.messages";
import { automationToolsMessages as toolsMessages } from "@/packages/automations/setting-up-automations/automation-tools.messages";
import { choosingTriggersMessages } from "@/packages/automations/choosing-triggers/choosing-triggers.messages";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import {
  createAutomation,
  changeToolSettings,
  chooseToolValue,
  formButton,
  readAutomation,
  readAutomationRuns,
  startFromTemplate,
  waitForAutomationRuns,
} from "../helpers/automation-fixture";
import {
  connectGithub,
  createGithubRepository,
  enableGithubRepository,
  pushToGithub,
} from "../helpers/github-fixture";
import {
  addGithubPerson,
  commitToGithubPullRequest,
  openGithubPullRequest,
  readBotComments,
  waitForBotComments,
} from "../helpers/github-review-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { chooseOption } from "../helpers/job-template-fixture";
import { BACKGROUND_WORK } from "../helpers/public-api";
import {
  connectSlack,
  createSlackWorkspace,
  inviteSlackBot,
  readSlackChannel,
} from "../helpers/slack-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const DAY_MS = 24 * 60 * 60_000;
const SOURCE_PATH = "locales/en-US.json";
const TRANSLATION_PATH = "locales/fr-FR.json";

const jsonFile = (strings: Record<string, string>) => `${JSON.stringify(strings, null, 2)}\n`;
const ENGLISH = { greeting: "Welcome aboard, {name}", cart: "Your cart" };
const WRONG_ALREADY = { goodbye: "Au revoir, {name" };
const HELP = { help: "Aide" };
/** What was in the file two days ago, and what a colleague adds now: one correct text and one not. */
const OLD_FRENCH = { ...WRONG_ALREADY, ...HELP };
const NEW_FRENCH = {
  ...WRONG_ALREADY,
  greeting: "Bienvenue à bord, {name",
  cart: "Votre panier",
  ...HELP,
};

/** A project, and a connected repository whose first files were committed two days ago. */
async function provisionRepository() {
  const page = getE2ePage();
  const owner = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(owner, "Code E2E");
  const repository = await createGithubRepository(
    { [SOURCE_PATH]: jsonFile(ENGLISH), [TRANSLATION_PATH]: jsonFile(OLD_FRENCH) },
    new Date(Date.now() - 2 * DAY_MS),
  );
  await connectGithub(page, owner, repository);
  await enableGithubRepository(page, repository);
  return { page, owner, project, repository };
}

/** Starts from a ready-made automation that posts to Slack, runs it, and returns what it posted. */
async function runDailyTemplate(name: string, skill: string) {
  const { page, owner, project, repository } = await provisionRepository();
  const slack = await createSlackWorkspace({
    name: "Harbour Tea",
    people: [{ name: "ann", email: owner.email }],
    channels: ["code"],
  });
  const [ann] = slack.people;
  const channel = slack.channels.find((candidate) => candidate.name === "code")!;
  await connectSlack(page, owner, slack, ann!);
  await inviteSlackBot(slack, ann!, channel.id);
  await pushToGithub(repository, { [TRANSLATION_PATH]: jsonFile(NEW_FRENCH) });

  await startFromTemplate(page, project, { card: name, name });
  await chooseToolValue(page, uiText(toolsMessages.repository), repository.fullName);
  await changeToolSettings(page, uiText(formMessages.sendToSlack), async () => {
    await page
      .getByLabel(uiText(slackChannelFieldMessages.channelLabel), { exact: true })
      .fill(channel.id);
  });
  const id = await createAutomation(page);
  expect(await readAutomation(id)).toMatchObject({
    name,
    skillIds: [skill, "post-to-slack"],
    triggerConfig: { mode: "scheduled", schedule: { cadence: "daily" } },
    toolConfig: { slack: { enabled: true, channelId: channel.id } },
  });

  const before = (await readSlackChannel(ann!, channel.id)).length;
  await formButton(page, uiText(detailMessages.runNow)).click();
  const run = await waitForAutomationRuns(id, 1);
  expect(run, JSON.stringify(run)).toMatchObject({ status: "succeeded", error: null });
  const messages = (await readSlackChannel(ann!, channel.id)).slice(before);
  expect(messages).toHaveLength(1);
  expect(messages[0]).toMatchObject({ user: slack.botUserId });
  return { repository, text: messages[0]!.text };
}

describe("ready-made automations that read code", () => {
  useE2eBrowser();

  // @journey flow.automation.code > flow.automation.templates
  it(
    "reviews the changes of the last day, and posts what is wrong with them to Slack",
    async () => {
      const { repository, text } = await runDailyTemplate(
        "Review code daily",
        "review-translation-changes",
      );
      expect(text).toContain("greeting");
      expect(text).toContain("Close the placeholder");
      // The same mistake from two days ago is not news.
      expect(text).not.toContain("goodbye");
      // The reviewer was given the skill's procedure.
      expect(
        (await aiRequestsWithText(repository.fullName, "Translation Review Results")).length,
      ).toBeGreaterThan(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.code > flow.automation.templates
  it(
    "sums up what changed in the last day, and posts it to Slack",
    async () => {
      const { text } = await runDailyTemplate(
        "Summarize changes daily",
        "summarize-localisation-changes",
      );
      expect(text).toContain("What changed");
      expect(text).toContain(TRANSLATION_PATH);
      // Nobody changed the English in the last day.
      expect(text).not.toContain(SOURCE_PATH);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey flow.automation.template > flow.automation.templates
  it(
    "reviews each pull request to main in one comment, which follows its next commits",
    async () => {
      const { page, project, repository } = await provisionRepository();
      const developer = await addGithubPerson(repository, { role: "write" });
      const name = "Notify on push blockers";
      await startFromTemplate(page, project, { card: name, name });
      await chooseOption(
        page,
        // The trigger's comes first. The tool that comments shows the same choice.
        page
          .getByRole("combobox", { name: uiText(choosingTriggersMessages.repositoryLabel) })
          .first(),
        repository.fullName,
      );
      const id = await createAutomation(page);
      expect(await readAutomation(id)).toMatchObject({
        name,
        skillIds: ["review-translation-changes", "comment-on-pull-request"],
        triggerConfig: { mode: "github" },
        toolConfig: { githubComment: { enabled: true } },
      });

      const { number } = await openGithubPullRequest(repository, {
        author: developer,
        branch: "french",
        files: { [TRANSLATION_PATH]: jsonFile(NEW_FRENCH) },
      });
      const run = await waitForAutomationRuns(id, 1);
      expect(run, JSON.stringify(run)).toMatchObject({ status: "succeeded" });
      const [first] = await waitForBotComments(repository, number, 1);
      expect(first!.body).toContain("greeting");
      expect(first!.body).toContain("Close the placeholder");
      // It is on main already, so it is not part of this pull request.
      expect(first!.body).not.toContain("goodbye");

      await commitToGithubPullRequest(repository, number, {
        [TRANSLATION_PATH]: jsonFile({ ...NEW_FRENCH, greeting: "Bienvenue à bord, {name}" }),
      });
      expect(await waitForAutomationRuns(id, 2)).toMatchObject({ status: "succeeded" });
      await vi.waitFor(async () => {
        const comments = await readBotComments(repository, number);
        expect(comments.map((comment) => comment.id)).toEqual([first!.id]);
        expect(comments[0]!.body).not.toContain("Close the placeholder");
      }, BACKGROUND_WORK);

      // A push to a branch without a pull request to main starts nothing.
      await pushToGithub(repository, { [TRANSLATION_PATH]: jsonFile(NEW_FRENCH) }, "experiment");
      expect(await readAutomationRuns(id)).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );
});
