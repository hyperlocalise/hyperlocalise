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
 * HL-2036: people send files to the workspace's email address and get them back translated.
 * docker/resend-mock-e2e stands in for Resend: it receives the emails and keeps the answers.
 */
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vite-plus/test";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  deliverAgain,
  jsonAttachment,
  readEmailJobs,
  repliesTo,
  sendEmail,
  turnOffEmailAgent,
  turnOnEmailAgent,
  waitForEmailJobs,
  waitForReplies,
  type EmailAttachment,
} from "../helpers/email-agent-fixture";
import { signInMember } from "../helpers/content-editor-fixture";
import type { SentEmail } from "../helpers/emails";
import { pngWithText, textInPng } from "../helpers/image-file";
import { localIds } from "../helpers/library-fixture";

const TEST_TIMEOUT_MS = 240_000;

/** A workspace whose email agent is on. */
async function provision() {
  const page = getE2ePage();
  const owner = await loginAsAdmin(page);
  const address = await turnOnEmailAgent(page, owner);
  const { organizationId } = await localIds(owner);
  return { page, owner, organizationId, address };
}

const imageAttachment = (filename: string, text: string): EmailAttachment => ({
  filename,
  contentType: "image/png",
  content: pngWithText(text),
});

const firstLine = ({ text }: SentEmail) => text.split("\n")[0]!;

/** The files in these emails: strings by key for JSON, and the text of an image. */
function filesIn(emails: readonly SentEmail[]) {
  const files = emails.flatMap(({ attachments }) =>
    attachments.map(({ filename, content }) => {
      const bytes = Buffer.from(content, "base64");
      const value = filename.endsWith(".png") ? textInPng(bytes) : JSON.parse(bytes.toString());
      return [filename, value] as const;
    }),
  );
  return Object.fromEntries(files);
}

describe("translating files by email", () => {
  useE2eBrowser();

  // @journey connect.mail
  it(
    "answers a file sent to the workspace's address with the translated file",
    async () => {
      const { owner, organizationId, address } = await provision();
      const subject = "Checkout strings";

      const { status } = await sendEmail({
        from: `Ann Harbour <${owner.email}>`,
        to: address,
        subject,
        text: "Please translate to French. Thanks!",
        attachments: [jsonAttachment("checkout.json", { title: "Checkout", pay: "Pay {amount}" })],
      });
      expect(status).toBe(200);

      const replies = await waitForReplies(owner.email, subject, 2);
      const receipt = replies.find(({ attachments }) => attachments.length === 0);
      const result = replies.find(({ attachments }) => attachments.length > 0);
      expect(firstLine(receipt!)).toContain("I've queued the file for translation into fr-FR");
      expect(receipt!.text).toContain("- checkout.json");
      expect(firstLine(result!)).toContain("checkout.json is now in French (France) (fr-FR)");
      expect(filesIn([result!])).toEqual({
        "checkout-fr-FR.json": { title: "[fr-FR] Checkout", pay: "[fr-FR] Pay {amount}" },
      });
      // Mail apps put both answers in the same conversation, and an answer to them comes back here.
      for (const reply of replies) {
        expect(reply.headers?.["In-Reply-To"]).toMatch(/^<.+@example\.test>$/);
        expect([reply.reply_to].flat()).toEqual([address]);
      }
      const jobs = await waitForEmailJobs(organizationId, { "checkout.json": "succeeded" });
      expect(jobs).toMatchObject([
        { input: { source: "email_agent", senderEmail: owner.email, targetLocales: ["fr-FR"] } },
      ]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.mail
  it(
    "asks for a missing language, and starts when the answer is only the language",
    async () => {
      const { owner, organizationId, address } = await provision();
      const subject = "Banner and strings";
      const email = { from: owner.email, to: address };

      await sendEmail({
        ...email,
        subject,
        text: "Please translate these.",
        attachments: [
          jsonAttachment("home.json", { welcome: "Welcome" }),
          imageAttachment("banner.png", "Summer sale"),
        ],
      });
      const [question] = await waitForReplies(owner.email, subject, 1);
      expect(firstLine(question!)).toContain("could you let me know the target language?");
      expect(question!.text).toContain("- banner.png\n- home.json");
      expect(await readEmailJobs(organizationId)).toEqual([]);

      // One more file goes with the answer. The files of the first email are not sent again.
      await sendEmail({
        ...email,
        subject: `Re: ${subject}`,
        text: "French",
        attachments: [jsonAttachment("footer.json", { terms: "Terms" })],
      });
      // The image, the receipt and two files.
      const replies = await waitForReplies(owner.email, subject, 5);
      expect(replies).toHaveLength(5);
      expect(filesIn(replies)).toEqual({
        "banner-fr-fr.png": "[fr-FR] Summer sale",
        "home-fr-FR.json": { welcome: "[fr-FR] Welcome" },
        "footer-fr-FR.json": { terms: "[fr-FR] Terms" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.mail
  it(
    "asks for a yes to a request it is unsure about, and starts after it",
    async () => {
      const { owner, organizationId, address } = await provision();
      const subject = "Something for the launch";
      const email = { from: owner.email, to: address };

      await sendEmail({
        ...email,
        subject,
        text: "Could someone translate this, perhaps in German? MOCK_AI_UNSURE",
        attachments: [jsonAttachment("launch.json", { title: "Launch day" })],
      });
      const [question] = await waitForReplies(owner.email, subject, 1);
      expect(firstLine(question!)).toContain('Please reply "yes" to start');
      expect(question!.text).toContain("Target: de-DE");
      expect(await readEmailJobs(organizationId)).toEqual([]);

      await sendEmail({ ...email, subject: `Re: ${subject}`, text: "Yes" });
      const replies = await waitForReplies(owner.email, subject, 3);
      expect(filesIn(replies)).toEqual({ "launch-de-DE.json": { title: "[de-DE] Launch day" } });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.mail
  it(
    "sends each file and image of an email back, and names the ones that failed",
    async () => {
      const { owner, organizationId, address } = await provision();
      const subject = "Two of each";

      await sendEmail({
        from: owner.email,
        to: address,
        subject,
        text: "Please translate to Japanese",
        attachments: [
          jsonAttachment("good.json", { save: "Save" }),
          jsonAttachment("bad.json", { save: "MOCK_AI_FAIL" }),
          imageAttachment("broken.png", "MOCK_AI_FAIL"),
          imageAttachment("sign.png", "Way out"),
        ],
      });

      // Each image, the receipt for the files, and each file.
      const replies = await waitForReplies(owner.email, subject, 5);
      expect(filesIn(replies)).toEqual({
        "sign-ja-jp.png": "[ja-JP] Way out",
        "good-ja-JP.json": { save: "[ja-JP] Save" },
      });
      const lines = replies.map(firstLine);
      expect(lines).toContainEqual("Sorry, I couldn't localize broken.png.");
      expect(lines).toContainEqual(
        expect.stringContaining("I hit a snag while processing bad.json"),
      );
      await waitForEmailJobs(organizationId, { "good.json": "succeeded", "bad.json": "failed" });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.mail
  it(
    "translates nothing for people outside the workspace, or when the agent is off",
    async () => {
      const { page, owner, organizationId, address } = await provision();
      const text = "Please translate to French";
      const attachments = [jsonAttachment("secret.json", { plan: "Plan" })];
      const stranger = `stranger-${randomUUID()}@elsewhere.test`;

      await sendEmail({ from: stranger, to: address, subject: "No account", text, attachments });
      const [noAccount] = await waitForReplies(stranger, "No account", 1);
      expect(firstLine(noAccount!)).toContain("only accepts requests from members");

      // Someone who only writes a member's address as the sender.
      const from = owner.email;
      await sendEmail({
        ...{ from, to: address, subject: "Pretender", text, attachments },
        authenticated: false,
      });
      const [pretender] = await waitForReplies(from, "Pretender", 1);
      expect(firstLine(pretender!)).toContain("could not verify");

      const inactive = "This inbound email address isn't active for one of your organizations.";
      const nowhere = "no-such-workspace@inbox.hyperlocalise.com";
      await sendEmail({ from, to: nowhere, subject: "Wrong address", text, attachments });
      expect(firstLine((await waitForReplies(from, "Wrong address", 1))[0]!)).toBe(inactive);

      await turnOffEmailAgent(page);
      await sendEmail({ from, to: address, subject: "Agent off", text, attachments });
      expect(firstLine((await waitForReplies(from, "Agent off", 1))[0]!)).toBe(inactive);

      // A member of another workspace, whose own agent is on.
      const other = await provision();
      await sendEmail({
        ...{ from: other.owner.email, to: address, subject: "Next door", text, attachments },
      });
      const [nextDoor] = await waitForReplies(other.owner.email, "Next door", 1);
      expect(firstLine(nextDoor!)).toBe(inactive);

      expect(await readEmailJobs(organizationId)).toEqual([]);
      expect(await readEmailJobs(other.organizationId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.mail
  it(
    "translates an email once when it is delivered twice, and never a forged one",
    async () => {
      const { page, owner, organizationId, address } = await provision();
      // A colleague may use the address too.
      const { identity: colleague } = await signInMember(page, owner, "translator");
      const from = colleague.email;
      const text = "Please translate to Spanish";
      const attachments = [jsonAttachment("menu.json", { tea: "Tea" })];

      const forged = await sendEmail({
        ...{ from, to: address, subject: "Forged", text, attachments },
        forged: true,
      });
      expect(forged.status).toBe(401);

      const { id } = await sendEmail({ from, to: address, subject: "Menu", text, attachments });
      expect((await deliverAgain(id)).status).toBe(200);
      await waitForReplies(from, "Menu", 2);
      expect((await deliverAgain(id)).status).toBe(200);

      // A later email is answered, so the ones before it had their turn.
      await sendEmail({ from, to: address, subject: "Later", text: "Please translate this" });
      await waitForReplies(from, "Later", 1);
      const replies = await repliesTo(from, "Menu");
      expect(replies).toHaveLength(2);
      expect(filesIn(replies)).toEqual({ "menu-es-ES.json": { tea: "[es-ES] Tea" } });
      expect(await repliesTo(from, "Forged")).toEqual([]);
      expect(await readEmailJobs(organizationId)).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.mail
  it(
    "says why it cannot work on an email",
    async () => {
      const { owner, organizationId, address } = await provision();
      const email = { from: owner.email, to: address };
      const translate = "Please translate to French";
      const file = jsonAttachment("copy.json", { copy: "Copy" });

      await Promise.all([
        sendEmail({ ...email, subject: "No file", text: translate }),
        sendEmail({ ...email, subject: "Check", text: "Please check this", attachments: [file] }),
        sendEmail({
          ...email,
          subject: "Gone",
          text: translate,
          attachments: [file],
          expired: true,
        }),
        sendEmail({
          ...email,
          subject: "Program",
          text: translate,
          attachments: [
            {
              filename: "setup.exe",
              contentType: "application/octet-stream",
              content: new Uint8Array([77, 90, 0, 1, 2, 3]),
            },
          ],
        }),
      ]);

      const [help] = await waitForReplies(owner.email, "No file", 1);
      expect(firstLine(help!)).toContain("send one or more supported files");
      const [check] = await waitForReplies(owner.email, "Check", 1);
      expect(firstLine(check!)).toBe("I can't handle localization checks by email yet.");
      const [gone] = await waitForReplies(owner.email, "Gone", 1);
      expect(firstLine(gone!)).toContain("couldn't retrieve the attachments");
      const program = (await waitForReplies(owner.email, "Program", 2)).map(({ text }) => text);
      expect(program).toContainEqual(expect.stringContaining("snag while processing setup.exe"));
      expect(program).toContainEqual(expect.stringContaining("file format may not be supported"));
      await waitForEmailJobs(organizationId, { "setup.exe": "failed" });
    },
    TEST_TIMEOUT_MS,
  );
});
