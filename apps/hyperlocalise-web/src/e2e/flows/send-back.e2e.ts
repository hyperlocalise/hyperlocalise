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
/*
 * A string sent back to its translator: what the translator does with the notice, what the next
 * step hears of it, and when a send back is refused or has nobody to tell.
 */
import { eq } from "drizzle-orm";
import type { Page } from "playwright";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorSegmentSendBackMessages as sendBackMessages } from "@/packages/content-editor/changing-strings/send-back.messages";
import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";

import { waitForDone } from "../helpers/done-mark";
import { getE2ePage, loginAsAdmin, loginAsIdentity, useE2eBrowser } from "../fixtures/browser";
import { openSecondBrowser, shareProjectWithPerson } from "../helpers/access-fixture";
import {
  approveTranslation,
  chooseStringAction,
  editorRow,
  openContentEditor,
  openRow,
  openTaskContentEditor,
  readTranslations,
  readUploadedFile,
  saveDraft,
  SAVED,
  seedSourceFile,
  seedTranslations,
  type SeededFile,
} from "../helpers/content-editor-fixture";
import {
  commentThread,
  openPanel,
  readNotifications,
  sendBackString,
} from "../helpers/editor-actions";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readJob, uploadSources } from "../helpers/job-page-fixture";
import { addTeammate, switchTo, type Teammate } from "../helpers/job-template-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import { seedMyJobs } from "../helpers/my-jobs-fixture";
import {
  announceChanges,
  expectNotices,
  markDone,
  openStringFromInbox,
  openTask,
  requestAs,
  saveTranslationAs,
  type PersonTask,
} from "../helpers/person-task-fixture";
import { downloadApprovedTranslations, openFilesPage } from "../helpers/project-files";
import { emulatorAccessToken } from "../helpers/session-cookie";
import { uiText } from "../helpers/ui-text";

const UI_TIMEOUT_MS = 30_000;
/** Several people sign in in turn, and the first test waits for an upload. */
const TEST_TIMEOUT_MS = 300_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const PAY = { key: "cart.pay", sourceText: "Pay now" };
const CANCEL = { key: "cart.cancel", sourceText: "Cancel order" };

/** A signed-in admin with a project in French and German, whose team the people added here join. */
async function signIn() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Send back E2E", {
    targetLocales: [FRENCH, GERMAN],
  });
  const admin: Teammate = { identity, userId: project.userId, displayName: "" };
  const add = (firstName: string, role: OrganizationMembershipRole) =>
    addTeammate(identity, project.organizationId, role, { firstName, lastName: "Sendback" });
  return { page, project, admin, add };
}

async function readComments(projectId: string) {
  return db
    .select({
      authorUserId: schema.projectTranslationComments.authorUserId,
      text: schema.projectTranslationComments.text,
      targetLocale: schema.projectTranslationComments.targetLocale,
    })
    .from(schema.projectTranslationComments)
    .where(eq(schema.projectTranslationComments.projectId, projectId));
}

/** Sends a string back through go-svc, as this person's editor would. */
function sendBackAs(
  person: Teammate,
  project: NativeProjectFixture,
  file: SeededFile,
  input: { key: string; targetLocale: string; reason: string; baseVersion?: number },
) {
  const { key, ...body } = input;
  return requestAs(
    person,
    "POST",
    `/projects/${project.projectId}/files/detail/cat/segments/${file.keyIds[key]}/send-back`,
    { sourcePath: file.sourcePath, ...body },
  );
}

async function expectTranslation(
  project: NativeProjectFixture,
  key: string,
  expected: { text: string; status: string },
) {
  await vi.waitFor(async () => {
    expect((await readTranslations(project.projectId))[key]).toEqual(expected);
  }, SAVED);
}

async function readApprovedDownload(page: Page, project: NativeProjectFixture, sourcePath: string) {
  await openFilesPage(page, project, sourcePath);
  const { content } = await downloadApprovedTranslations(page, sourcePath, FRENCH);
  return JSON.parse(content.toString("utf8")) as { cart: Record<string, string> };
}

describe("a string sent back", () => {
  useE2eBrowser();

  // @journey review.back > review.back.fix
  it(
    "is fixed by its translator from the notice, approved, and stays out of the approved download until then",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const pia = await add("Pia", "reviewer");
      const sourcePath = "checkout.json";
      await uploadSources(page, project, [
        {
          name: sourcePath,
          content: JSON.stringify({ cart: { pay: PAY.sourceText, cancel: CANCEL.sourceText } }),
          keys: [PAY.key, CANCEL.key],
        },
      ]);
      const file = await readUploadedFile(project.projectId, sourcePath);
      const task = { makerUserId: admin.userId, file } as const;
      const [editId] = await seedMyJobs(project, [
        {
          ...task,
          title: "Translate the checkout",
          status: "waiting_for_review",
          step: "edit",
          ownerUserId: tess.userId,
        },
      ]);
      const [reviewId] = await seedMyJobs(project, [
        {
          ...task,
          title: "Proofread the checkout",
          status: "queued",
          step: "proofread",
          ownerUserId: pia.userId,
          afterJobId: editId!,
        },
      ]);
      const edit: PersonTask = { id: editId!, title: "Translate the checkout" };
      const review: PersonTask = { id: reviewId!, title: "Proofread the checkout" };
      for (const [key, text] of [
        [PAY.key, "Payer"],
        [CANCEL.key, "Annuler la commande"],
      ] as const) {
        await saveTranslationAs(tess, project, file, { key, targetLocale: FRENCH, text });
      }
      const done = await requestAs(tess, "POST", `/jobs/${edit.id}/mark-done`);
      expect(done.status, JSON.stringify(done.body)).toBe(200);
      await announceChanges([edit, review]);
      await expectNotices(project, review, [["job_opened", pia.userId]], "job_opened");

      // The reviewer approves both, then sends one of them back.
      await switchTo(page, pia);
      await openTaskContentEditor(page, project, review.id);
      for (const { key, sourceText } of [CANCEL, PAY]) {
        await approveTranslation(editorRow(page, sourceText));
        await vi.waitFor(async () => {
          expect((await readTranslations(project.projectId))[key]?.status).toBe("approved");
        }, SAVED);
      }
      await openContentEditor(page, project, sourcePath);
      const reason = "Say “maintenant”, as on the button.";
      await openRow(editorRow(page, PAY.sourceText));
      await sendBackString(page, editorRow(page, PAY.sourceText), reason);
      await waitForDone(page, sendBackMessages.sentBackTaskReopened);
      await expectTranslation(project, PAY.key, { text: "Payer", status: "rejected" });
      expect(await readComments(project.projectId)).toEqual([
        { authorUserId: pia.userId, text: reason, targetLocale: FRENCH },
      ]);
      expect(await readJob(edit.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: tess.userId,
      });
      expect(await readApprovedDownload(page, project, sourcePath)).toMatchObject({
        cart: { cancel: "Annuler la commande" },
      });
      expect(JSON.stringify(await readApprovedDownload(page, project, sourcePath))).not.toContain(
        "Payer",
      );

      // Tess opens the notice, which leads to the string with the reason beside it.
      await switchTo(page, tess);
      await openStringFromInbox(page, project, { key: PAY.key, quote: reason });
      const row = editorRow(page, PAY.sourceText);
      await row
        .and(page.locator("[data-focused]"))
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openPanel(page, "comments");
      await commentThread(page, reason).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await saveDraft(page, row, "Payer maintenant");
      await vi.waitFor(async () => {
        const fixed = (await readTranslations(project.projectId))[PAY.key];
        expect(fixed?.text).toBe("Payer maintenant");
        expect(fixed?.status).not.toBe("rejected");
      }, SAVED);
      await openTask(page, project, edit);
      await markDone(page);
      await vi.waitFor(async () => {
        expect((await readJob(edit.id)).status).toBe("succeeded");
      }, SAVED);

      // The proofread was open all along, so nobody hears a second time that it opened.
      await announceChanges([edit, review]);
      expect(await readJob(review.id)).toMatchObject({
        status: "waiting_for_review",
        ownerUserId: pia.userId,
      });
      await expectNotices(project, review, [["job_opened", pia.userId]], "job_opened");

      await switchTo(page, pia);
      await openTaskContentEditor(page, project, review.id);
      await approveTranslation(editorRow(page, PAY.sourceText));
      await expectTranslation(project, PAY.key, { text: "Payer maintenant", status: "approved" });
      expect(await readApprovedDownload(page, project, sourcePath)).toEqual({
        cart: { pay: "Payer maintenant", cancel: "Annuler la commande" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey review.back.refused
  it(
    "is refused without a reason, in a language the reviewer does not have, and over a newer text",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const file = await seedSourceFile(project, "locales/checkout.json", [
        { ...PAY, text: "Payer", status: "needs_review" },
      ]);
      await seedTranslations(project, GERMAN, {
        [PAY.key]: { text: "Bezahlen", status: "needs_review" },
      });
      await seedMyJobs(project, [
        {
          title: "Translate the checkout",
          status: "waiting_for_review",
          step: "edit",
          makerUserId: admin.userId,
          ownerUserId: tess.userId,
          file,
        },
      ]);

      // Rita reviews German only: the project is shared with her, and she is not in its team.
      const rita = await add("Rita", "reviewer");
      const teamId = await createTeam(project.organizationId, "French only");
      await db
        .insert(schema.teamMemberships)
        .values([admin, tess].map(({ userId }) => ({ teamId, userId, role: "member" as const })));
      await setProjectTeam(project.projectId, teamId);
      await shareProjectWithPerson(
        `Bearer ${await emulatorAccessToken(admin.identity)}`,
        project.organizationSlug,
        {
          projectId: project.projectId,
          workosUserId: rita.identity.workosUserId,
          locales: [GERMAN],
          role: "reviewer",
        },
      );
      const input = { key: PAY.key, targetLocale: FRENCH, reason: "Too short" };
      expect(await sendBackAs(rita, project, file, input)).toMatchObject({
        status: 403,
        body: { error: "forbidden" },
      });
      expect(await sendBackAs(admin, project, file, { ...input, reason: "  " })).toMatchObject({
        status: 400,
        body: { error: "send_back_reason_required" },
      });

      // The dialog does not send without a reason either.
      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, PAY.sourceText);
      await openRow(row);
      await chooseStringAction(page, row, sendBackMessages.sendBackAction);
      const dialog = page.getByRole("dialog", { name: uiText(sendBackMessages.dialogTitle) });
      const confirm = dialog.getByRole("button", {
        name: uiText(sendBackMessages.confirm),
        exact: true,
      });
      const reason = dialog.getByRole("textbox", { name: uiText(sendBackMessages.reasonLabel) });
      await reason.fill("   ");
      await confirm.click();
      await dialog.getByText(uiText(sendBackMessages.reasonRequired), { exact: true }).waitFor();

      // Tess saves another text while the reviewer writes. Theirs was about the old one.
      await reason.fill("Too short");
      const isSendBack = (url: URL) => url.pathname.endsWith("/send-back");
      await page.route(isSendBack, async (route) => {
        if (route.request().method() === "POST") {
          await saveTranslationAs(tess, project, file, {
            key: PAY.key,
            targetLocale: FRENCH,
            text: "Payer maintenant",
          });
        }
        await route.continue();
      });
      const [refused] = await Promise.all([
        page.waitForResponse(
          (response) =>
            response.request().method() === "POST" && isSendBack(new URL(response.url())),
          { timeout: UI_TIMEOUT_MS },
        ),
        confirm.click(),
      ]);
      await page.unroute(isSendBack);
      expect(refused.status()).toBe(409);
      expect(await refused.json()).toMatchObject({ error: "stale_base" });
      const saved = (await readTranslations(project.projectId))[PAY.key];
      expect(saved?.text).toBe("Payer maintenant");
      expect(saved?.status).not.toBe("rejected");
      expect(await readComments(project.projectId)).toEqual([]);
      expect(await readNotifications(project.projectId)).toEqual([]);

      // The reviewer now sees the newer text, and may send that one back with the same reason.
      await row.getByText("Payer maintenant").first().waitFor({
        state: "attached",
        timeout: UI_TIMEOUT_MS,
      });
      await confirm.click();
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await expectTranslation(project, PAY.key, { text: "Payer maintenant", status: "rejected" });
      expect(await readComments(project.projectId)).toEqual([
        { authorUserId: admin.userId, text: "Too short", targetLocale: FRENCH },
      ]);

      // Rita may send strings back in German.
      const other = await openSecondBrowser(page);
      try {
        await loginAsIdentity(other.page, rita.identity);
        await openContentEditor(other.page, project, file.sourcePath, undefined, GERMAN);
        const german = editorRow(other.page, PAY.sourceText);
        await openRow(german);
        await chooseStringAction(other.page, german, sendBackMessages.sendBackAction);
        await other.page
          .getByRole("dialog", { name: uiText(sendBackMessages.dialogTitle) })
          .waitFor({ state: "visible" });
      } finally {
        await other.close();
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey review.back.gone
  it(
    "tells nobody when its translator left the workspace or lost the project",
    async () => {
      const { page, project, admin, add } = await signIn();
      const tess = await add("Tess", "translator");
      const eve = await add("Eve", "translator");
      const file = await seedSourceFile(project, "locales/checkout.json", [PAY, CANCEL]);
      const work = [
        { person: tess, key: PAY.key, sourceText: PAY.sourceText, text: "Payer" },
        { person: eve, key: CANCEL.key, sourceText: CANCEL.sourceText, text: "Annuler" },
      ];
      for (const { person, key, text } of work) {
        const [taskId] = await seedMyJobs(project, [
          {
            title: `Work of ${person.displayName}`,
            status: "waiting_for_review",
            step: "edit",
            makerUserId: admin.userId,
            ownerUserId: person.userId,
            file,
          },
        ]);
        await saveTranslationAs(person, project, file, { key, targetLocale: FRENCH, text });
        // Handed on, so that no task of theirs opens the string either.
        const answer = await requestAs(admin, "POST", "/jobs/bulk", {
          action: "update",
          jobIds: [taskId],
          changes: { ownerWorkosUserId: admin.identity.workosUserId },
        });
        expect(answer.status, JSON.stringify(answer.body)).toBe(200);
      }

      const left = await requestAs(admin, "DELETE", `/members/${tess.identity.workosUserId}`);
      expect(left.status, JSON.stringify(left.body)).toBeLessThan(300);
      // Eve stays in the workspace, but the project moves to a team without her.
      const teamId = await createTeam(project.organizationId, "Without Eve");
      await db
        .insert(schema.teamMemberships)
        .values({ teamId, userId: admin.userId, role: "member" });
      await setProjectTeam(project.projectId, teamId);

      await openContentEditor(page, project, file.sourcePath);
      for (const { key, sourceText, text } of work) {
        const row = editorRow(page, sourceText);
        await openRow(row);
        await sendBackString(page, row, `About ${key}`);
        await waitForDone(page, sendBackMessages.sentBackNobodyNotified);
        await expectTranslation(project, key, { text, status: "rejected" });
      }
      expect((await readComments(project.projectId)).map(({ text }) => text).sort()).toEqual(
        work.map(({ key }) => `About ${key}`).sort(),
      );
      const notices = await readNotifications(project.projectId);
      expect(notices.filter(({ type }) => type === "sent_back")).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );
});
