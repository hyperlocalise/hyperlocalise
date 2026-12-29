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
 *
 * Videos in a project: an MP4 that AI translates, and a screen recording that shows linguists where
 * their strings are. The AI mock changes no frames: a video's text is in the file, and a translated
 * video is the same file with the translated text (helpers/video-file.ts).
 */
import { randomUUID } from "node:crypto";
import { mkdtemp, open, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { and, eq } from "drizzle-orm";
import type { Locator, Page } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { soundWaveMessages } from "@/components/ui/sound-wave.messages";
import { captureVideoDialogMessages as dialogMessages } from "@/packages/screenshots/timing-video-strings/capture-video-dialog.messages";
import { capturesSectionMessages as captureMessages } from "@/packages/screenshots/managing-captures/captures-section.messages";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { imageTextListMessages } from "@/packages/content-editor/editing-images/image-text-list.messages";
import { imageViewerMessages } from "@/packages/content-editor/editing-images/image-viewer.messages";
import { videoTextListMessages } from "@/packages/content-editor/editing-videos/video-text-list.messages";
import { videoTimelineMessages as timelineMessages } from "@/packages/content-editor/editing-videos/video-timeline.messages";
import { videoWorkspaceMessages } from "@/packages/content-editor/editing-videos/video-workspace.messages";
import { contentEditorVideoPreviewMessages as previewMessages } from "@/packages/content-editor/previewing-strings/video-preview.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";
import { jobFailureCodeMessages } from "@/packages/jobs/following-jobs/job-failure-code.messages";
import { VIDEO_CAPTURE_MAX_BYTES } from "@/lib/visual-context/video-capture-upload";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { REFUSED_STATUSES } from "../helpers/access-fixture";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  openRow,
  provisionEditorFixture,
  readTranslations,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { openPanel } from "../helpers/editor-actions";
import {
  addSourceFile,
  FILE_JOB_WORK,
  signInToNewWorkspace,
  startFileJob,
  waitForFileJob,
} from "../helpers/file-job-fixture";
import { requestImage } from "../helpers/image-fixture";
import { openJobPage } from "../helpers/job-page-fixture";
import {
  provisionNativeProjectFixture,
  type NativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { createTeam, setProjectTeam } from "../helpers/library-fixture";
import {
  downloadApprovedTranslations,
  openFilesPage,
  translateFileAndWait,
  uploadFileInBrowser,
} from "../helpers/project-files";
import { createApiKey, uploadSourceFile, waitForStrings } from "../helpers/public-api";
import { button, openScreenshotsPage, type UploadFile } from "../helpers/screenshot-fixture";
import { chooseProperty } from "../helpers/property-menu";
import { languageNameText, uiPattern, uiText } from "../helpers/ui-text";
import { wavTone } from "../helpers/wav-file";
import { mp4WithText, textInMp4, VIDEO_SECONDS } from "../helpers/video-file";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const MP4 = "video/mp4";

const CART = "Your cart";
const PAY = "Pay now";
const STRINGS = [
  { key: "checkout.cart", sourceText: CART },
  { key: "checkout.pay", sourceText: PAY },
];

/** The translated videos of a project. */
function readVideos(projectId: string) {
  return db
    .select({
      locale: schema.projectVideoVariants.targetLocale,
      status: schema.projectVideoVariants.status,
      fileId: schema.projectVideoVariants.storedFileId,
    })
    .from(schema.projectVideoVariants)
    .where(eq(schema.projectVideoVariants.projectId, projectId));
}

/** How many files the jobs of a project saved. */
async function countOutputs(projectId: string) {
  const files = await db
    .select({ id: schema.storedFiles.id })
    .from(schema.storedFiles)
    .where(and(eq(schema.storedFiles.projectId, projectId), eq(schema.storedFiles.role, "output")));
  return files.length;
}

/** A new project with one video that AI has translated into French. */
async function provisionTranslatedVideo(source: Buffer) {
  const { identity } = await signInToNewWorkspace();
  const page = getE2ePage();
  const project = await provisionNativeProjectFixture(identity, "Videos E2E", {
    sourceLocale: "en-US",
    targetLocales: [FRENCH],
  });
  const name = `tour-${randomUUID().slice(0, 8)}.mp4`;
  await uploadFileInBrowser(page, project, { name, mimeType: MP4, content: source });
  const [job] = await translateFileAndWait(page, project, name);
  expect(job!.status).toBe("succeeded");
  expect(await readVideos(project.projectId)).toEqual([
    { locale: FRENCH, status: "needs_review", fileId: expect.any(String) },
  ]);
  return { page, project, name };
}

/** The original or the translated video that is open in the editor. */
function videoStage(page: Page, title: MessageDescriptor) {
  return page.getByRole("region", { name: uiText(title), exact: true });
}

// ---------------------------------------------------------------------------------------------
// Recordings on the Screenshots page
// ---------------------------------------------------------------------------------------------

/** A recording to upload. Its text only keeps two recordings apart. */
function recording(name: string): UploadFile {
  return { name, mimeType: MP4, buffer: Buffer.from(mp4WithText(name)) };
}

function captures(page: Page) {
  return page.getByRole("region", { name: uiText(captureMessages.sectionTitle) });
}

function capture(page: Page, title: string) {
  return captures(page)
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: title, exact: true }) });
}

/** Picks files, by content or by path, in the section for previews and videos. */
async function pickRecordings(page: Page, files: UploadFile[] | string) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    button(captures(page), captureMessages.uploadButton).click({ timeout: UI_TIMEOUT_MS }),
  ]);
  await chooser.setFiles(files);
}

async function expectCaptureUpload(page: Page, name: string, message: MessageDescriptor) {
  await captures(page)
    .getByRole("listitem")
    .filter({ hasText: name })
    // The size stands before the outcome.
    .getByText(uiText(message))
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** Uploads a recording on the Screenshots page and opens it there. */
async function uploadRecording(page: Page, project: NativeProjectFixture, title: string) {
  await openScreenshotsPage(page, project);
  await pickRecordings(page, [recording(`${title}.mp4`)]);
  await expectCaptureUpload(page, `${title}.mp4`, captureMessages.uploadDone);
  await button(capture(page, title), captureMessages.actions).click({ timeout: UI_TIMEOUT_MS });
  await page.getByRole("menuitem", { name: uiText(captureMessages.viewVideo) }).click();
  const dialog = page.getByRole("dialog", {
    name: uiText(dialogMessages.title, { name: title }),
    exact: true,
  });
  await dialog
    .getByLabel(uiText(dialogMessages.playerLabel), { exact: true })
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return dialog;
}

/** Marks a string as on screen between two times of the open recording. */
async function markString(dialog: Locator, text: string, start: string, end: string) {
  await dialog
    .getByRole("textbox", { name: uiText(dialogMessages.start), exact: true })
    .fill(start);
  await dialog.getByRole("textbox", { name: uiText(dialogMessages.end), exact: true }).fill(end);
  await dialog.getByRole("searchbox").fill(text);
  await button(dialog.getByRole("listitem").filter({ hasText: text }), captureMessages.bind).click({
    timeout: UI_TIMEOUT_MS,
  });
  await button(dialog, dialogMessages.seekTo, { start, end }).waitFor({
    state: "visible",
    timeout: UI_TIMEOUT_MS,
  });
}

/** The recording beside the string that is open in the editor. */
async function openRecording(page: Page) {
  await openPanel(page, "visual");
  const preview = page.getByTestId("content-editor-video-preview");
  await preview.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
  return preview;
}

function player(preview: Locator, title: string) {
  return preview.getByLabel(uiText(previewMessages.playerLabel, { title }), { exact: true });
}

/** Waits until the player has loaded the video and stands still at this second. */
async function expectPausedAt(video: Locator, seconds: number) {
  await vi.waitFor(
    async () => {
      const state = await video.evaluate((element: HTMLVideoElement) => ({
        seconds: element.currentTime,
        paused: element.paused,
        hasLoaded: element.readyState >= HTMLMediaElement.HAVE_METADATA,
      }));
      expect(state).toEqual({ seconds, paused: true, hasLoaded: true });
    },
    { timeout: UI_TIMEOUT_MS, interval: 250 },
  );
}

/** An administrator, signed in, and a project of theirs with one file of two strings. */
async function provision() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  return { page, owner, ...(await provisionEditorFixture(owner, STRINGS)) };
}

describe("translated videos", () => {
  useE2eBrowser();

  // @journey files.video > files.video.review
  it(
    "translates an uploaded video, and delivers it once a person approved it",
    async () => {
      const { page, project, name } = await provisionTranslatedVideo(
        Buffer.from(mp4WithText("Welcome\nSee you soon")),
      );
      const { projectId } = project;

      await openContentEditor(page, project, name);
      const translated = videoStage(page, videoWorkspaceMessages.translated).locator("video");
      await expectPausedAt(translated, 0);
      expect(await translated.evaluate((video: HTMLVideoElement) => video.duration)).toBe(
        VIDEO_SECONDS,
      );
      await button(
        page.getByTestId("content-editor-workspace:center"),
        contentEditorFileViewMessages.approve,
      ).click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(
        async () => expect(await readVideos(projectId)).toMatchObject([{ status: "approved" }]),
        SAVED,
      );

      await openFilesPage(page, project, name);
      const { content } = await downloadApprovedTranslations(page, name, FRENCH);
      expect(textInMp4(content)).toBe(`[${FRENCH}] Welcome\n[${FRENCH}] See you soon`);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.video.list
  it(
    "lists the texts of a video beside it, and makes a new version with what people write there",
    async () => {
      const { page, project, name } = await provisionTranslatedVideo(
        Buffer.from(mp4WithText("Welcome\nGoodbye")),
      );
      const [first] = await readVideos(project.projectId);
      const id = randomUUID().slice(0, 8);
      const start = {
        seconds: 1,
        time: "0:01.0",
        source: `Welcome ${id}`,
        translation: `Bienvenue ${id}`,
      };
      const last = {
        seconds: 3,
        time: "0:03.0",
        source: `Goodbye ${id}`,
        translation: `Au revoir ${id}`,
      };

      await openContentEditor(page, project, name);
      const video = videoStage(page, videoWorkspaceMessages.translated).locator("video");
      await expectPausedAt(video, 0);
      const panel = page.getByRole("complementary", {
        name: uiText(videoWorkspaceMessages.panel),
        exact: true,
      });
      const sourceField = (index: number) =>
        panel.getByLabel(uiText(imageTextListMessages.sourceText, { index }), { exact: true });
      const translationField = (index: number) =>
        panel.getByLabel(uiText(imageTextListMessages.replacement, { index, locale: FRENCH }), {
          exact: true,
        });
      const expectListed = () =>
        vi.waitFor(
          async () => {
            const listed = [];
            for (const [index, { time }] of [start, last].entries()) {
              const number = index + 1;
              await button(panel, videoTextListMessages.goTo, { index: number, time }).waitFor({
                timeout: 1_000,
              });
              listed.push([
                await sourceField(number).inputValue(),
                await translationField(number).inputValue(),
              ]);
            }
            expect(listed).toEqual(
              [start, last].map(({ source, translation }) => [source, translation]),
            );
          },
          { timeout: UI_TIMEOUT_MS, interval: 250 },
        );

      // Added in the wrong order: the list follows the video.
      for (const { seconds, source, translation } of [last, start]) {
        await page
          .getByRole("slider", { name: uiText(videoWorkspaceMessages.seek), exact: true })
          .fill(String(seconds));
        await button(panel, videoWorkspaceMessages.add).click({ timeout: UI_TIMEOUT_MS });
        // Each new text is the first of the video so far.
        await sourceField(1).fill(source);
        await translationField(1).fill(translation);
      }
      await expectListed();

      // Enter goes on to the next text, and the video goes to its moment.
      await expectPausedAt(video, start.seconds);
      await translationField(1).press("Enter");
      await expectPausedAt(video, last.seconds);
      await vi.waitFor(async () => {
        const isFocused = (element: Element) => element === document.activeElement;
        expect(await translationField(2).evaluate(isFocused)).toBe(true);
      }, SAVED);

      await button(panel, videoWorkspaceMessages.save).click();
      await panel
        .getByText(uiText(videoWorkspaceMessages.savedHint), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await openContentEditor(page, project, name);
      await expectListed();

      await button(panel, videoWorkspaceMessages.regenerate).click({ timeout: UI_TIMEOUT_MS });
      await vi.waitFor(async () => {
        const [current] = await readVideos(project.projectId);
        expect(current).toMatchObject({ status: "needs_review", fileId: expect.any(String) });
        expect(current!.fileId).not.toBe(first!.fileId);
      }, FILE_JOB_WORK);
      expect(
        await aiRequestsWithText(start.source, start.translation, last.source, last.translation),
      ).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.original
  it(
    "shows the original over the translated video for as long as S is held",
    async () => {
      const { page, project, name } = await provisionTranslatedVideo(
        Buffer.from(mp4WithText("Welcome")),
      );
      await openContentEditor(page, project, name);
      const original = videoStage(page, videoWorkspaceMessages.original);
      const compare = page.getByRole("button", {
        name: uiPattern(imageViewerMessages.holdToCompare),
      });
      // The editor opens with both videos side by side, where there is nothing to hold.
      await original.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await compare.count()).toBe(0);
      await button(page, contentEditorFileViewMessages.closeComparison).click();
      await compare.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await original.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      await page.keyboard.down("s");
      await original.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await compare.getAttribute("aria-pressed")).toBe("true");
      await page.keyboard.up("s");
      await original.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.video.sound
  it(
    "draws the sound of both languages on one time line, and warns when the translation runs on",
    async () => {
      const { page, project, name } = await provisionTranslatedVideo(
        Buffer.from(mp4WithText("Welcome")),
      );
      const [video] = await readVideos(project.projectId);
      // The AI mock makes no sound. The editor reads the sound with a request of its own, so only
      // that one gets a tone, and the players still play the real files.
      await page.route(/\/assets\/[^/?]+(\?.*)?$/, async (route) => {
        if (route.request().resourceType() !== "fetch") {
          return route.fallback();
        }
        const isTranslation = route.request().url().includes(video!.fileId!);
        await route.fulfill({ contentType: "audio/wav", body: wavTone(isTranslation ? 4.5 : 2) });
      });

      await openContentEditor(page, project, name);
      const timeline = videoStage(page, videoWorkspaceMessages.timeline);
      await timeline
        .getByText(uiText(timelineMessages.tooLong, { length: "2.5s" }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(
        await timeline.getByText(uiText(soundWaveMessages.none), { exact: true }).count(),
      ).toBe(0);

      // People pick which of the two they watch and hear.
      const heard = (locale: string) =>
        timeline
          .getByRole("radiogroup", { name: uiText(timelineMessages.language), exact: true })
          .getByRole("radio", { name: languageNameText(locale), exact: true });
      expect(await heard(FRENCH).isChecked()).toBe(true);
      await heard("en-US").click();
      await vi.waitFor(async () => expect(await heard("en-US").isChecked()).toBe(true), SAVED);
      expect(await heard(FRENCH).isChecked()).toBe(false);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.video > files.video.failed
  it(
    "fails with a reason and saves no video when the service refuses it or it is too short",
    async () => {
      const workspace = await signInToNewWorkspace();
      const page = getE2ePage();
      const refused = `refused-${randomUUID().slice(0, 8)}.mp4`;
      const short = `short-${randomUUID().slice(0, 8)}.mp4`;
      const cases = [
        {
          filename: refused,
          content: mp4WithText("MOCK_AI_FAIL"),
          code: "video_localization_failed",
          reason: jobFailureCodeMessages.videoFailed,
        },
        {
          filename: short,
          content: mp4WithText("Too short", 2),
          code: "video_duration_unsupported",
          reason: jobFailureCodeMessages.videoLength,
        },
      ];
      for (const { filename, content, code, reason } of cases) {
        const file = await addSourceFile(workspace, {
          strings: {},
          content,
          filename,
          fileFormat: "mp4",
        });
        const jobId = await startFileJob(file);
        const job = await waitForFileJob(jobId);
        expect(job.status).toBe("failed");
        expect(job.outcome.code).toBe(code);
        expect(job.outcome.outputFiles).toBeUndefined();
        expect((await readVideos(file.projectId)).filter(({ fileId }) => fileId)).toEqual([]);
        expect(await countOutputs(file.projectId)).toBe(0);
        await openJobPage(page, file.project, jobId);
        await page
          .getByText(uiText(reason), { exact: true })
          .first()
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }
      // The service was asked for the first video only.
      const statuses = (await aiRequestsWithText(refused)).map(({ status }) => status);
      expect(new Set(statuses)).toEqual(new Set([400]));
      expect(await aiRequestsWithText(short)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey files.video > files.video.access
  it(
    "opens a video's address only for people who can see the project",
    async () => {
      const workspace = await signInToNewWorkspace();
      const page = getE2ePage();
      const file = await addSourceFile(workspace, {
        strings: {},
        content: mp4WithText("Not public yet"),
        filename: "tour.mp4",
        fileFormat: "mp4",
        targetLocales: [FRENCH, GERMAN],
      });
      expect(await waitForFileJob(await startFileJob(file))).toMatchObject({
        status: "succeeded",
        lastError: null,
      });
      const fileIds = (await readVideos(file.projectId)).map(({ fileId }) => fileId!);
      expect(fileIds).toHaveLength(2);
      const statuses = () =>
        Promise.all(
          fileIds.map(async (id) => (await requestImage(page, file.project, id)).status()),
        );
      expect(await statuses()).toEqual([200, 200]);

      // A colleague outside the project's team, a person of another workspace, then nobody.
      await setProjectTeam(
        file.projectId,
        await createTeam(file.organizationId, `E2E Owner Team ${randomUUID().slice(0, 8)}`),
      );
      const colleague = await provisionWorkspaceMember(workspace.identity, "translator");
      await page.context().clearCookies();
      await loginAsIdentity(page, colleague);
      for (const status of await statuses()) expect(REFUSED_STATUSES).toContain(status);
      await page.context().clearCookies();
      await loginAsAdmin(page);
      for (const status of await statuses()) expect(REFUSED_STATUSES).toContain(status);
      await page.context().clearCookies();
      for (const status of await statuses()) expect(REFUSED_STATUSES).toContain(status);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("screen recordings", () => {
  useE2eBrowser();

  // @journey query.screenshot.recording
  it(
    "shows a recording at the second where the open string is on screen",
    async () => {
      const { page, project, file } = await provision();
      const dialog = await uploadRecording(page, project, "Checkout tour");
      await markString(dialog, PAY, "0:02", "0:04");

      await openContentEditor(page, project, file.sourcePath);
      await openRow(editorRow(page, PAY));
      const preview = await openRecording(page);
      await expectPausedAt(player(preview, "Checkout tour"), 2);
      await button(preview, previewMessages.seekTo, { start: "0:02.0", end: "0:04.0" }).waitFor();

      // The other string is not in the recording.
      await openRow(editorRow(page, CART));
      await preview.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.recording.captions
  it(
    "plays the text being typed as the caption over a recording",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { secret } = await createApiKey(page, identity);
      const project = await provisionNativeProjectFixture(identity, "Captions E2E", {
        targetLocales: [FRENCH],
      });
      await ensureDefaultWorkspaceTeamMembership({
        organizationId: project.organizationId,
        userId: project.userId,
      });
      const captions = `captions-${randomUUID().slice(0, 8)}.srt`;
      const first = "Open your cart";
      const second = "Then pay";
      await uploadSourceFile(
        secret,
        project.projectId,
        captions,
        `1\n00:00:00,500 --> 00:00:01,500\n${first}\n\n2\n00:00:03,000 --> 00:00:04,500\n${second}\n`,
        captions,
      );
      await waitForStrings(secret, project.projectId, captions, 2);

      const dialog = await uploadRecording(page, project, "Cart tour");
      await chooseProperty(dialog, uiText(dialogMessages.captionsTitle), captions);
      await dialog
        .getByText(uiText(dialogMessages.captionsCues, { count: 2 }), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });

      await openContentEditor(page, project, captions);
      await openRow(editorRow(page, second));
      const preview = await openRecording(page);
      await expectPausedAt(player(preview, "Cart tour"), 3);
      const caption = preview.getByTestId("content-editor-video-captions");
      await caption.getByText(second, { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      await typeTranslation(page, editorRow(page, second), "Puis payez");
      await caption.getByText("Puis payez", { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await readTranslations(project.projectId)).toEqual({});
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.recording.refused
  it(
    "refuses a recording over 200 MB and a file that is no video",
    async () => {
      const { page, project } = await provision();
      await openScreenshotsPage(page, project);
      await pickRecordings(page, [
        { name: "notes.mp4", mimeType: MP4, buffer: Buffer.from("Not a video") },
      ]);
      await expectCaptureUpload(page, "notes.mp4", captureMessages.errorVideoUnreadable);

      const folder = await mkdtemp(join(tmpdir(), "e2e-recording-"));
      try {
        // Only its size is written, so the file takes no space on the disk.
        const path = join(folder, "long.mp4");
        const file = await open(path, "w");
        await file.truncate(VIDEO_CAPTURE_MAX_BYTES + 1);
        await file.close();
        await pickRecordings(page, path);
        await expectCaptureUpload(page, "long.mp4", captureMessages.errorVideoTooLarge);
      } finally {
        await rm(folder, { recursive: true, force: true });
      }
      await captures(page)
        .getByText(uiText(captureMessages.emptyTitle), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.recording.unavailable
  it(
    "lets a linguist translate and approve a string whose recording does not load",
    async () => {
      const { page, project, file } = await provision();
      const dialog = await uploadRecording(page, project, "Lost tour");
      await markString(dialog, PAY, "0:02", "0:04");
      const source = await dialog
        .getByLabel(uiText(dialogMessages.playerLabel), { exact: true })
        .getAttribute("src");
      const { origin, pathname } = new URL(source!);
      await page.route(
        (url) => url.origin === origin && url.pathname === pathname,
        (route) => route.abort(),
      );

      await openContentEditor(page, project, file.sourcePath);
      const row = editorRow(page, PAY);
      await openRow(row);
      const preview = await openRecording(page);
      await preview
        .getByText(uiText(previewMessages.unavailable), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await typeTranslation(page, row, "Payer");
      await approveTranslation(row);
      await vi.waitFor(
        async () =>
          expect(await readTranslations(project.projectId)).toEqual({
            "checkout.pay": { text: "Payer", status: "approved" },
          }),
        SAVED,
      );
    },
    TEST_TIMEOUT_MS,
  );
});
