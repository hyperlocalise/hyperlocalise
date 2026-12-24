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
 * HL-2037: people have files and images translated by the Slack bot. docker/slack-mock-e2e stands
 * in for Slack, and the AI mock does what the message asks for with the assistant's real tools.
 *
 * The bot posts a translated image in the thread. It says that it queued a file, whose translation
 * is then in the project: nothing posts it back to Slack yet.
 */
import { and, asc, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import type { EmulatorIdentity } from "../helpers/emulator-identity";
import { downloadJobOutput, waitForFileJob } from "../helpers/file-job-fixture";
import { pngWithText, textInPng } from "../helpers/image-file";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds } from "../helpers/library-fixture";
import { createApiKey } from "../helpers/public-api";
import {
  connectSlack,
  createSlackWorkspace,
  disableSlack,
  inviteSlackBot,
  makeSlackBusy,
  postSlackFiles,
  postSlackMessage,
  readSlackFiles,
  readSlackReplies,
  sendSlackEvent,
  slackMessagesToRefuse,
  waitForSlackReplies,
  type SlackMessage,
  type SlackPerson,
} from "../helpers/slack-fixture";

const TEST_TIMEOUT_MS = 240_000;

type Slack = Parameters<typeof createSlackWorkspace>[0];

/** Connects the signed-in person's workspace to Slack, with the bot in the first channel. */
async function connect(
  owner: EmulatorIdentity,
  { people = [], channels = ["launches"] }: Partial<Slack> = {},
) {
  const page = getE2ePage();
  const { organizationId } = await localIds(owner);
  const slack = await createSlackWorkspace({
    name: "Harbour Tea",
    people: [{ name: "ann", email: owner.email }, ...people],
    channels,
  });
  const ann = slack.people[0]!;
  const channel = slack.channels[0]!.id;
  await connectSlack(page, owner, slack, ann);
  await inviteSlackBot(slack, ann, channel);
  return { page, owner, organizationId, slack, ann, channel, bot: `<@${slack.botUserId}>` };
}

async function provision(slack?: Partial<Slack>) {
  const page = getE2ePage();
  await page.context().clearCookies();
  return connect(await loginAsAdmin(page), slack);
}

const jsonFile = (name: string, strings: Record<string, string>) => ({
  name,
  content: JSON.stringify(strings),
});

const imageFile = (name: string, text: string) => ({ name, content: pngWithText(text) });

/** The text of each image in these messages, by file name. */
async function imagesIn(person: SlackPerson, messages: readonly SlackMessage[]) {
  const files = await readSlackFiles(person, messages);
  return Object.fromEntries([...files].map(([name, image]) => [name, textInPng(image)]));
}

function readJobs(organizationId: string) {
  return db
    .select({ id: schema.jobs.id, projectId: schema.jobs.projectId })
    .from(schema.jobs)
    .where(eq(schema.jobs.organizationId, organizationId));
}

/** What people asked the bot in this workspace. */
function readConversations(organizationId: string) {
  return db
    .select({ title: schema.interactions.title, projectId: schema.interactions.projectId })
    .from(schema.interactions)
    .where(eq(schema.interactions.organizationId, organizationId));
}

describe("work from Slack", () => {
  useE2eBrowser();

  // @journey connect.slack.file
  it(
    "translates a file from a message in the project it names, and refuses other kinds of file",
    async () => {
      const { page, owner, organizationId, ann, channel, bot } = await provision();
      const app = await provisionNativeProjectFixture(owner, "Mobile app");
      const site = await provisionNativeProjectFixture(owner, "Website");

      const asked = await postSlackFiles(
        ann,
        channel,
        `${bot} please translate this to French in ${site.projectName}`,
        [
          jsonFile("checkout.json", { title: "Checkout", pay: "Pay {amount}" }),
          { name: "notes.zip", content: "PK" },
        ],
      );

      const [refusal, , answer] = await waitForSlackReplies(ann, channel, asked, 3);
      expect(refusal!.text).toContain("not a supported text translation source yet");
      expect(refusal!.text).toContain("notes.zip");
      expect(refusal!.text).not.toContain("checkout.json");
      expect(answer!.text).toBe("I queued checkout.json for fr-FR.");

      const jobs = await readJobs(organizationId);
      expect(jobs).toEqual([{ id: expect.any(String), projectId: site.projectId }]);
      expect(await readConversations(organizationId)).toEqual([
        { title: expect.any(String), projectId: site.projectId },
      ]);
      expect(app.projectId).not.toBe(site.projectId);

      const job = await waitForFileJob(jobs[0]!.id);
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      const { secret } = await createApiKey(page, owner);
      const { text } = await downloadJobOutput(secret, job.outcome, "fr-FR");
      expect(JSON.parse(text)).toEqual({
        title: "[fr-FR] Checkout",
        pay: "[fr-FR] Pay {amount}",
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack.file
  it(
    "queues nothing for a member in a project they cannot open",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const owner = await loginAsAdmin(page);
      // The project belongs to a team. This member has signed in once and is in no team.
      const project = await provisionNativeProjectFixture(owner, "Website");
      const member = await provisionWorkspaceMember(owner, "developer");
      await page.context().clearCookies();
      await loginAsIdentity(page, member);
      await page.context().clearCookies();
      await loginAsIdentity(page, owner);
      const { organizationId, slack, ann, channel, bot } = await connect(owner, {
        people: [{ name: "max", email: member.email }],
      });
      const text = `${bot} please translate this to French in ${project.projectName}`;
      const files = [jsonFile("menu.json", { open: "Open" })];

      const refused = await postSlackFiles(slack.people[1]!, channel, text, files);
      const [, answer] = await waitForSlackReplies(ann, channel, refused, 2);
      expect(answer!.text).toBe("I can't find that project.");
      expect(await readJobs(organizationId)).toEqual([]);

      const asked = await postSlackFiles(ann, channel, `${text}, please`, files);
      const [, queued] = await waitForSlackReplies(ann, channel, asked, 2);
      expect(queued!.text).toBe("I queued menu.json for fr-FR.");
      expect(await readJobs(organizationId)).toMatchObject([{ projectId: project.projectId }]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack.image
  it(
    "translates an image in its thread, then changes it and adds a language without a new upload",
    async () => {
      const { organizationId, ann, channel, bot } = await provision();
      const asked = await postSlackFiles(ann, channel, `${bot} please translate to French`, [
        imageFile("banner.png", "Summer sale"),
      ]);
      // "On it", then the image, then a message about it.
      const first = await waitForSlackReplies(ann, channel, asked, 3);
      expect(first[2]!.text).toContain("Here is the localized version of banner.png for fr-FR");
      expect(await imagesIn(ann, first)).toEqual({ "banner-fr-fr.png": "[fr-FR] Summer sale" });

      // The thread says which image and which language.
      await postSlackMessage(ann, channel, `${bot} once more - use a shorter headline`, asked);
      const changed = (await waitForSlackReplies(ann, channel, asked, 7)).slice(3);
      expect(changed[3]!.text).toContain("Here is the localized version of banner.png for fr-FR");
      expect(await imagesIn(ann, changed)).toEqual({ "banner-fr-fr.png": "[fr-FR] Summer sale" });

      await postSlackMessage(ann, channel, `${bot} and in German`, asked);
      const german = (await waitForSlackReplies(ann, channel, asked, 11)).slice(7);
      expect(await imagesIn(ann, german)).toEqual({ "banner-de-de.png": "[de-DE] Summer sale" });

      // What the person asked to change is kept with the image that was made for it.
      const outputs = await db
        .select({ metadata: schema.storedFiles.metadata })
        .from(schema.storedFiles)
        .where(
          and(
            eq(schema.storedFiles.organizationId, organizationId),
            eq(schema.storedFiles.role, "output"),
          ),
        )
        .orderBy(asc(schema.storedFiles.createdAt));
      const made = outputs.flatMap(({ metadata: { targetLocale, instructions } }) =>
        targetLocale ? [{ targetLocale, instructions }] : [],
      );
      expect(made).toEqual([
        { targetLocale: "fr-FR", instructions: null },
        { targetLocale: "fr-FR", instructions: "use a shorter headline" },
        { targetLocale: "de-DE", instructions: null },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack.image
  it(
    "asks for the language of an image, and names an image that could not be translated",
    async () => {
      const { ann, channel, bot } = await provision();
      const asked = await postSlackFiles(ann, channel, `${bot} please translate these`, [
        imageFile("sign.png", "Way out"),
        imageFile("broken.png", "MOCK_AI_FAIL"),
      ]);
      const [, question] = await waitForSlackReplies(ann, channel, asked, 2);
      expect(question!.text).toContain("I need the target language");

      await postSlackMessage(ann, channel, `${bot} Japanese`, asked);
      // The person's answer, "On it", the image with its message, and the one that failed.
      const replies = await waitForSlackReplies(ann, channel, asked, 7);
      expect(await imagesIn(ann, replies)).toEqual({ "sign-ja-jp.png": "[ja-JP] Way out" });
      expect(replies.at(-1)!.text).toContain("I couldn't localize broken.png right now");
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack
  it(
    "answers a message once when Slack sends it twice, and not at all when Slack did not send it",
    async () => {
      const { organizationId, slack, ann, channel, bot } = await provision();
      const text = `${bot} hello once`;
      const ts = await postSlackMessage(ann, channel, text);
      await waitForSlackReplies(ann, channel, ts, 2);

      const event = { user: ann.id, channel, text, ts };
      // Slack sends a mention as both kinds of event, and each again when it got no answer.
      expect(await sendSlackEvent(slack, { ...event, type: "message" })).toBe(200);
      expect(await sendSlackEvent(slack, { ...event, type: "app_mention" })).toBe(200);
      const forged = { ...event, type: "message", text: `${bot} forged`, ts: `${ts}1` } as const;
      expect(await sendSlackEvent(slack, forged, "not-the-signing-secret")).toBe(401);

      // The bot has done what came before this once it has answered it.
      const last = await postSlackMessage(ann, channel, `${bot} hello again`);
      await waitForSlackReplies(ann, channel, last, 2);
      expect(await readSlackReplies(ann, channel, ts)).toHaveLength(2);
      expect((await readConversations(organizationId)).map(({ title }) => title).sort()).toEqual([
        expect.stringContaining("hello again"),
        expect.stringContaining("hello once"),
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack.image
  it(
    "works in a private channel, and only where the bot was invited, for its own workspace's people",
    async () => {
      const { organizationId, slack, ann, channel, bot } = await provision({
        people: [{ name: "otto", email: "otto@partner.test", outsider: true }],
        channels: [{ name: "secret-launch", isPrivate: true }, "without-the-bot"],
      });
      const otto = slack.people[1]!;
      const elsewhere = slack.channels[1]!.id;
      const image = [imageFile("poster.png", "Opening night")];
      const text = `${bot} please translate to French`;

      const unheard = await postSlackFiles(ann, elsewhere, text, image);
      const outside = await postSlackFiles(otto, channel, `${text}, from outside`, image);
      const asked = await postSlackFiles(ann, channel, text, image);

      const replies = await waitForSlackReplies(ann, channel, asked, 3);
      expect(await imagesIn(ann, replies)).toEqual({ "poster-fr-fr.png": "[fr-FR] Opening night" });
      expect(await readSlackReplies(ann, elsewhere, unheard)).toEqual([]);
      expect(await readSlackFiles(ann, await readSlackReplies(ann, channel, outside))).toEqual(
        new Map(),
      );
      expect(await readConversations(organizationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.slack.image
  it(
    "sends the answer again when Slack is busy, and stops answering once Slack is turned off",
    async () => {
      const { page, organizationId, slack, ann, channel, bot } = await provision();
      await makeSlackBusy(slack, 2);
      const asked = await postSlackMessage(ann, channel, `${bot} hello while busy`);
      const replies = await waitForSlackReplies(ann, channel, asked, 2);
      expect(replies[1]!.text).toContain("hello while busy");
      expect(await slackMessagesToRefuse(slack)).toBe(0);

      await disableSlack(page);
      const ignored = await postSlackFiles(ann, channel, `${bot} please translate to French`, [
        imageFile("late.png", "Too late"),
      ]);
      // Nothing shows that the bot will stay silent, so give it the time it needs to answer.
      await new Promise((resolve) => setTimeout(resolve, 5_000));
      expect(await readSlackReplies(ann, channel, ignored)).toEqual([]);
      expect(await readConversations(organizationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );
});
