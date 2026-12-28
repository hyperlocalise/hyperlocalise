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
 * Working on a translated image: its copy, AI edits, approval, and who may do what. The AI mock
 * writes what it was asked into the image it returns (helpers/image-file.ts). The editor draws the
 * image again before it sends it, so an edited image holds the text of its last edit only.
 */
import { randomUUID } from "node:crypto";

import { asc, eq } from "drizzle-orm";
import type { Locator, Page, Route } from "playwright";
import type { MessageDescriptor } from "react-intl";
import { describe, expect, it, vi } from "vite-plus/test";

import { contentEditorStaleFileNoticeMessages } from "@/packages/content-editor/working-together/stale-file-notice.messages";
import { contentEditorCommentThreadsMessages as threadMessages } from "@/packages/content-editor/commenting-on-strings/comment-threads.messages";
import { contentEditorFileViewMessages } from "@/components/content-editor/file-view/content-editor-file-view.messages";
import { imageTextListMessages } from "@/packages/content-editor/editing-images/image-text-list.messages";
import { imageViewerMessages } from "@/packages/content-editor/editing-images/image-viewer.messages";
import { generateImageMessages } from "../../packages/content-editor/generating-files/file-generate-dialog.messages";
import { multilingualImageGalleryMessages as galleryMessages } from "@/packages/content-editor/translating-images/image-gallery.messages";
import { generateImageActionMessages } from "../../packages/content-editor/editing-images/image-edit.messages";
import { savedStatusMessages } from "../../packages/strings/describing-strings/saved-status.messages";
import { lottiePreviewMessages as lottieMessages } from "../../packages/content-editor/previewing-strings/lottie-preview.messages";
import { contentEditorSourceChangedMessages } from "../../packages/strings/describing-strings/source-changed-badge.messages";
import { imageEditMessages } from "@/packages/content-editor/editing-images/image-edit.messages";
import { db, schema } from "@/lib/database/client";
import { ensureDefaultWorkspaceTeamMembership } from "@/lib/teams/default-workspace-team";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceMember,
  useE2eBrowser,
} from "../fixtures/browser";
import { shareProjectWithPerson } from "../helpers/access-fixture";
import {
  openContentEditor,
  openSecondEditor,
  readTranslations,
} from "../helpers/content-editor-fixture";
import { aiRequestsWithText } from "../helpers/ai-provider-fixture";
import { applyLayoutPreset, languageName } from "../helpers/document-fixture";
import { startFileJob, waitForFileJob } from "../helpers/file-job-fixture";
import {
  openKnowledge,
  provisionGuidelineWorld,
  seedAssignment,
  seedGuideline,
} from "../helpers/guideline-fixture";
import { pngWithText } from "../helpers/image-file";
import {
  provisionTranslatedImage,
  readImage,
  readImageEdit,
  readImageText,
  readVariant,
  requestImage,
  sendImage,
  uploadImage as uploadSourceImage,
} from "../helpers/image-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createTeam, localIds, setProjectTeam } from "../helpers/library-fixture";
import { openMembersPage, orgRequest } from "../helpers/members";
import {
  downloadApprovedTranslations,
  downloadTranslations,
  openFilesPage,
} from "../helpers/project-files";
import {
  commentThread,
  openResolvedThread,
  openPanel,
  postCommentOnOpen,
  replyAndResolve,
} from "../helpers/editor-actions";
import { createApiKey, uploadSourceFile, waitForStrings } from "../helpers/public-api";
import { button } from "../helpers/screenshot-fixture";
import { languageOptionText, uiPattern, uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;
/** Time for an AI edit to be asked for, stored and shown. */
const IMAGE_SAVED = { timeout: 60_000, interval: 250 };
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const UPLOAD_LIMIT_BYTES = 25 * 1024 * 1024;

type TranslatedImage = Awaited<ReturnType<typeof provisionTranslatedImage>>;

/** Opens an image with all its languages side by side. */
async function openGallery(page: Page, image: Pick<TranslatedImage, "project" | "sourcePath">) {
  await openContentEditor(page, image.project, image.sourcePath);
  await applyLayoutPreset(page, "all-languages");
  await galleryCard(page, FRENCH).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

/** One language's image in the gallery, with its actions. */
function galleryCard(page: Page, locale: string) {
  return page
    .getByRole("article")
    .filter({ has: page.getByRole("heading", { name: languageOptionText(locale), exact: true }) });
}

/** Starts an action on one language's image, in the gallery or on the open file. */
async function chooseEdit(page: Page, locale: string, action: MessageDescriptor) {
  const actions = page.getByRole("group", {
    name: uiText(imageEditMessages.actions, { language: languageName(locale) }),
    exact: true,
  });
  await button(actions, action).click({ timeout: UI_TIMEOUT_MS });
}

/** Where a point of the image is on the screen, from its shares of the image's width and height. */
async function pointOnImage(page: Page, x: number, y: number) {
  const overlay = page.getByTestId("image-edit-overlay");
  await overlay.scrollIntoViewIfNeeded({ timeout: UI_TIMEOUT_MS });
  const box = (await overlay.boundingBox())!;
  return [box.x + box.width * x, box.y + box.height * y] as const;
}

/** Draws a line across the middle of the image that is being edited. */
async function drawLine(page: Page) {
  await page.mouse.move(...(await pointOnImage(page, 0.3, 0.5)));
  await page.mouse.down();
  await page.mouse.move(...(await pointOnImage(page, 0.6, 0.5)), { steps: 5 });
  await page.mouse.up();
}

/** Marks an area of a language's image in the gallery and asks for this change. */
async function askForChange(page: Page, locale: string, instruction: string) {
  await chooseEdit(page, locale, imageEditMessages.markup);
  await drawLine(page);
  const card = galleryCard(page, locale);
  await card
    .getByRole("textbox", { name: uiText(imageEditMessages.describeChange), exact: true })
    .fill(instruction);
  await button(card, imageEditMessages.apply).click();
}

/** Waits until a language has another image than this one, and returns it. */
function waitForNewImage(
  image: Pick<TranslatedImage, "projectId">,
  locale: string,
  previousFileId: string,
) {
  return vi.waitFor(async () => {
    const variant = await readVariant(image.projectId, locale);
    expect(variant.fileId).not.toBe(previousFileId);
    return variant;
  }, IMAGE_SAVED);
}

/** Waits until a language's card in the gallery shows this image and is ready for the next edit. */
async function expectShown(page: Page, locale: string, fileId: string) {
  await galleryCard(page, locale)
    .locator(`img[src*="${fileId}"]`)
    .first()
    .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
}

async function expectAlert(scope: Page | Locator, message: MessageDescriptor) {
  await scope
    .getByRole("alert")
    .filter({ hasText: uiText(message) })
    .waitFor({ state: "visible", timeout: IMAGE_SAVED.timeout });
}

/** The one above the image: the string's own editor beside it has an Approve button too. */
function approveImageButton(page: Page) {
  return button(
    page.getByTestId("content-editor-workspace:center"),
    contentEditorFileViewMessages.approve,
  );
}

/** Approves the image that is open in the editor. */
async function approveImage(page: Page, image: TranslatedImage, locale: string) {
  await approveImageButton(page).click({ timeout: UI_TIMEOUT_MS });
  await vi.waitFor(
    async () =>
      expect(await readVariant(image.projectId, locale)).toMatchObject({ status: "approved" }),
    IMAGE_SAVED,
  );
}

/** Uploads a file as the translated image that is open in the editor. */
async function uploadImage(page: Page, content: Buffer) {
  const [chooser] = await Promise.all([
    page.waitForEvent("filechooser"),
    button(page, imageViewerMessages.upload).click({ timeout: UI_TIMEOUT_MS }),
  ]);
  await chooser.setFiles({ name: "banner.png", mimeType: "image/png", buffer: content });
}

/** Downloads the approved French image from the Files page. */
async function downloadFrench(page: Page, image: TranslatedImage) {
  await openFilesPage(page, image.project, image.sourcePath);
  return (await downloadApprovedTranslations(page, image.sourcePath, FRENCH)).content;
}

/** Changes the review status of a translated image through go-svc, as the editor does. */
function setImageStatus(
  authorization: string,
  image: TranslatedImage,
  targetLocale: string,
  status: "approved" | "rejected",
) {
  return orgRequest(
    authorization,
    image.project.organizationSlug,
    "PATCH",
    `/projects/${image.projectId}/files/detail/cat/images/status`,
    { sourcePath: image.sourcePath, targetLocale, status },
  );
}

/** The parts of an edit that only takes the background away. */
function backgroundEdit(image: TranslatedImage, targetLocale: string, content: Buffer) {
  return {
    sourcePath: image.sourcePath,
    targetLocale,
    kind: "removeBackground",
    image: { name: "image.png", mimeType: "image/png", buffer: content },
  };
}

describe("translated images", () => {
  useE2eBrowser();

  // @journey document.image
  // @journey document.image.list
  it(
    "shows an image in every language, and makes a new one with the wording a person writes",
    async () => {
      const image = await provisionTranslatedImage("Sign out\nSee you soon", [GERMAN, FRENCH]);
      const { page, project, projectId } = image;
      const german = await readVariant(projectId, GERMAN);
      const french = await readVariant(projectId, FRENCH);

      await openGallery(page, image);
      await galleryCard(page, image.sourceLocale)
        .getByText(uiText(galleryMessages.original), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await expectShown(page, GERMAN, german.fileId);
      await expectShown(page, FRENCH, french.fileId);

      // The editor is open in French: this moves it to German.
      await button(page, imageEditMessages.editCopyAria, {
        language: languageName(GERMAN),
      }).click();
      const layers = page.getByRole("complementary", {
        name: uiText(imageViewerMessages.layers),
        exact: true,
      });
      await button(layers, imageViewerMessages.extract).click({ timeout: UI_TIMEOUT_MS });
      await layers.getByRole("button", { name: /Sign out/ }).click({ timeout: UI_TIMEOUT_MS });
      await layers.getByLabel(uiPattern(imageTextListMessages.replacement)).fill("Abmelden");
      await button(page, generateImageMessages.saveRegenerate).click();
      await button(page.getByRole("dialog"), generateImageMessages.saveRegenerate).click();

      const rewritten = await waitForNewImage(image, GERMAN, german.fileId);
      expect(rewritten.status).toBe("needs_review");
      expect(await readImageText(page, project, rewritten.fileId)).toBe(
        `Abmelden\n[${GERMAN}] See you soon`,
      );
      expect(await readVariant(projectId, FRENCH)).toEqual(french);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.original
  it(
    "shows the original over the translated image for as long as S or the button is held",
    async () => {
      const image = await provisionTranslatedImage("Spring sale", [FRENCH]);
      const { page } = image;
      await openContentEditor(page, image.project, image.sourcePath);
      const editor = page.getByTestId("content-editor-workspace:center");
      // The editor opens with both images side by side.
      await button(editor, contentEditorFileViewMessages.closeComparison).click({
        timeout: UI_TIMEOUT_MS,
      });
      const picture = (alt: MessageDescriptor) =>
        editor.getByRole("img", { name: uiText(alt), exact: true });
      const original = picture(imageViewerMessages.sourceAlt);
      // The button also names its key.
      const compare = editor.getByRole("button", {
        name: uiPattern(imageViewerMessages.holdToCompare),
      });
      await picture(imageViewerMessages.targetAlt).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await original.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });

      const expectOriginalWhile = async (
        press: () => Promise<void>,
        release: () => Promise<void>,
      ) => {
        await press();
        await original.waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
        expect(await compare.getAttribute("aria-pressed")).toBe("true");
        expect(await original.getAttribute("src")).not.toBe(
          await picture(imageViewerMessages.targetAlt).getAttribute("src"),
        );
        await release();
        await original.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
        expect(await compare.getAttribute("aria-pressed")).toBe("false");
      };
      await expectOriginalWhile(
        () => page.keyboard.down("s"),
        () => page.keyboard.up("s"),
      );
      await compare.hover();
      await expectOriginalWhile(
        () => page.mouse.down(),
        () => page.mouse.up(),
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey guide.follow.image
  it(
    "gives AI the guideline that fits the text in an image when a person makes it again",
    async () => {
      const page = getE2ePage();
      const world = await provisionGuidelineWorld(page);
      const image = await uploadSourceImage(world.secret, world.projectA, world.sourceText, [
        FRENCH,
      ]);
      const job = await waitForFileJob(await startFileJob(image));
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      const first = await readVariant(image.projectId, FRENCH);

      // The guideline comes in after the image was translated, which is why a person makes it again.
      const auth = await openKnowledge(page, world);
      const documentId = await seedGuideline(auth, world);
      await seedAssignment(auth, world, documentId, world.projectA);
      const guidedRequests = () => aiRequestsWithText(world.content, `Target locale: ${FRENCH}`);
      expect(await guidedRequests()).toEqual([]);

      await openGallery(page, image);
      await expectShown(page, FRENCH, first.fileId);
      await button(page, generateImageActionMessages.regenerateAria, {
        language: languageName(FRENCH),
      }).click({ timeout: UI_TIMEOUT_MS });

      const again = await waitForNewImage(image, FRENCH, first.fileId);
      expect(await readImageText(page, image.project, again.fileId)).toBe(
        `[${FRENCH}] ${world.sourceText}`,
      );
      expect(await guidedRequests()).toHaveLength(1);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.part
  it(
    "changes a marked area, erases an object and removes the background, each as a new version",
    async () => {
      const image = await provisionTranslatedImage("Spring sale", [GERMAN, FRENCH]);
      const { page, project, projectId } = image;
      const german = await readVariant(projectId, GERMAN);
      await openGallery(page, image);

      const edits: Array<{ kind: string; text: string; make: () => Promise<void> }> = [
        {
          kind: "markup",
          text: "Changed: Make the price bigger",
          make: () => askForChange(page, FRENCH, "Make the price bigger"),
        },
        {
          kind: "erase",
          text: "Erased:",
          make: async () => {
            await chooseEdit(page, FRENCH, imageEditMessages.erase);
            await drawLine(page);
            await button(galleryCard(page, FRENCH), imageEditMessages.applyErase).click();
          },
        },
        {
          kind: "removeBackground",
          text: "Background removed",
          make: () => chooseEdit(page, FRENCH, imageEditMessages.removeBackground),
        },
      ];
      let previous = await readVariant(projectId, FRENCH);
      const original = await readImage(page, project, previous.fileId);
      const first = previous.fileId;
      for (const { kind, text, make } of edits) {
        await expectShown(page, FRENCH, previous.fileId);
        await make();
        const next = await waitForNewImage(image, FRENCH, previous.fileId);
        expect(next.status, kind).toBe("needs_review");
        expect(await readImageText(page, project, next.fileId)).toBe(text);
        expect(await readImageEdit(next.fileId)).toEqual({
          imageEdit: kind,
          previousStoredFileId: previous.fileId,
        });
        previous = next;
      }

      // Every version stays stored, and the other language is as it was.
      expect(await readImage(page, project, first)).toEqual(original);
      expect(await readVariant(projectId, GERMAN)).toEqual(german);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.reference
  // @journey document.image.notes
  it(
    "sends the reference images of a note with the edit, and leaves out other files",
    async () => {
      const image = await provisionTranslatedImage("New season", [FRENCH]);
      const { page, project, projectId } = image;
      const before = await readVariant(projectId, FRENCH);
      const logo = Buffer.from(pngWithText("Logo", { width: 40, height: 40, color: [200, 0, 0] }));
      await openGallery(page, image);

      await chooseEdit(page, FRENCH, imageEditMessages.comment);
      await page.mouse.click(...(await pointOnImage(page, 0.3, 0.3)));
      const overlay = page.getByTestId("image-edit-overlay");
      const note = overlay.getByRole("textbox", {
        name: uiText(imageEditMessages.note, { number: 1 }),
        exact: true,
      });
      await note.fill("Use this logo");
      const reference = (number: number) =>
        button(overlay, imageEditMessages.removeReference, { number });

      await overlay.locator('input[type="file"]').setInputFiles([
        { name: "brief.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7") },
        { name: "logo.png", mimeType: "image/png", buffer: logo },
      ]);
      await reference(1).waitFor({ state: "attached", timeout: UI_TIMEOUT_MS });
      expect(await reference(2).count()).toBe(0);

      await note.evaluate(
        (input, bytes) => {
          const clipboardData = new DataTransfer();
          clipboardData.items.add(
            new File([Uint8Array.from(bytes)], "pasted.png", { type: "image/png" }),
          );
          input.dispatchEvent(
            new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true }),
          );
        },
        [...logo],
      );
      await reference(2).waitFor({ state: "attached", timeout: UI_TIMEOUT_MS });

      await note.press("Enter");
      await button(page, imageEditMessages.apply).click();
      const edited = await waitForNewImage(image, FRENCH, before.fileId);
      expect(await readImageText(page, project, edited.fileId)).toBe(
        "Noted: 1. Use this logo (reference: image 2 and image 3) (reference images: 2)",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.version
  it(
    "downloads the approved image, asks before editing it, and goes back to an earlier one",
    async () => {
      const image = await provisionTranslatedImage("Free delivery", [FRENCH]);
      const { page, project, projectId } = image;
      const first = await readVariant(projectId, FRENCH);
      const firstContent = await readImage(page, project, first.fileId);
      await openContentEditor(page, project, image.sourcePath);
      await approveImage(page, image, FRENCH);
      expect(await downloadFrench(page, image)).toEqual(firstContent);

      await openGallery(page, image);
      await galleryCard(page, FRENCH)
        .getByText(uiText(savedStatusMessages.approved), { exact: true })
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      const dialog = page
        .getByRole("alertdialog")
        .or(page.getByRole("dialog"))
        .filter({
          hasText: uiText(imageEditMessages.editApprovedTitle, { language: languageName(FRENCH) }),
        });
      await chooseEdit(page, FRENCH, imageEditMessages.removeBackground);
      await button(dialog, galleryMessages.cancel).click({ timeout: UI_TIMEOUT_MS });
      await dialog.waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      expect(await readVariant(projectId, FRENCH)).toEqual({ ...first, status: "approved" });

      await chooseEdit(page, FRENCH, imageEditMessages.removeBackground);
      await button(dialog, imageEditMessages.editApprovedConfirm).click({
        timeout: UI_TIMEOUT_MS,
      });
      const second = await waitForNewImage(image, FRENCH, first.fileId);
      expect(second.status).toBe("needs_review");

      // The editor lists no earlier versions: a person puts one back by uploading it.
      await openContentEditor(page, project, image.sourcePath);
      await applyLayoutPreset(page, "visual");
      await uploadImage(page, firstContent);
      const third = await waitForNewImage(image, FRENCH, second.fileId);
      expect(third.status).toBe("needs_review");
      await page
        .getByRole("region", { name: uiText(imageViewerMessages.targetAlt), exact: true })
        .locator(`img[src*="${third.fileId}"]`)
        .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await approveImage(page, image, FRENCH);
      expect((await readVariant(projectId, FRENCH)).fileId).toBe(third.fileId);
      expect(await downloadFrench(page, image)).toEqual(firstContent);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.failed
  it(
    "keeps the last image when the AI service refuses an edit or an upload is not usable",
    async () => {
      const image = await provisionTranslatedImage("Members only", [FRENCH]);
      const { page, project, projectId, sourcePath } = image;
      const before = await readVariant(projectId, FRENCH);
      await openGallery(page, image);
      await askForChange(page, FRENCH, "MOCK_AI_FAIL");
      await expectAlert(galleryCard(page, FRENCH), imageEditMessages.editError);
      await expectShown(page, FRENCH, before.fileId);

      const target = { sourcePath, targetLocale: FRENCH };
      expect(
        await sendImage(page, project, "upload", {
          ...target,
          file: { name: "banner.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF") },
        }),
      ).toEqual({ status: 400, error: "unsupported_image_response" });
      expect(
        await sendImage(page, project, "upload", {
          ...target,
          file: {
            name: "banner.png",
            mimeType: "image/png",
            buffer: Buffer.alloc(UPLOAD_LIMIT_BYTES + 1),
          },
        }),
      ).toEqual({ status: 400, error: "file_upload_too_large" });
      expect(await readVariant(projectId, FRENCH)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.clash
  it(
    "refuses an edit of an image that a colleague replaced meanwhile",
    async () => {
      const image = await provisionTranslatedImage("Last chance", [FRENCH]);
      const { page, project, projectId } = image;
      const before = await readVariant(projectId, FRENCH);
      const colleague = await provisionWorkspaceMember(image.identity, "reviewer");
      const { organizationId, userId } = await localIds(colleague);
      await ensureDefaultWorkspaceTeamMembership({ organizationId, userId });
      await openGallery(page, image);
      await expectShown(page, FRENCH, before.fileId);

      // Holds the first person's edit until the colleague's image is saved.
      const editRequests = (url: URL) => url.pathname.endsWith("/images/edit");
      const held = Promise.withResolvers<Route>();
      await page.route(editRequests, (route) => held.resolve(route));
      const second = await openSecondEditor(page, colleague, project, image.sourcePath);
      let theirs: Awaited<ReturnType<typeof readVariant>>;
      try {
        await chooseEdit(page, FRENCH, imageEditMessages.removeBackground);
        const edit = await held.promise;
        await uploadImage(second.page, Buffer.from(pngWithText("Dernière chance")));
        theirs = await waitForNewImage(image, FRENCH, before.fileId);
        await edit.continue();
      } finally {
        await second.context.close();
        await page.unroute(editRequests);
      }

      await expectAlert(
        galleryCard(page, FRENCH),
        contentEditorStaleFileNoticeMessages.imageEditRefused,
      );
      expect(await readVariant(projectId, FRENCH)).toEqual(theirs);
      expect(await readImageText(page, project, theirs.fileId)).toBe("Dernière chance");

      // The card now shows the colleague's image, and an edit of that one is saved.
      await expectShown(page, FRENCH, theirs.fileId);
      await chooseEdit(page, FRENCH, imageEditMessages.removeBackground);
      const edited = await waitForNewImage(image, FRENCH, theirs.fileId);
      expect(await readImageEdit(edited.fileId)).toEqual({
        imageEdit: "removeBackground",
        previousStoredFileId: theirs.fileId,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.source
  it(
    "sends translations back to review when the source image changes, until they are made again",
    async () => {
      const image = await provisionTranslatedImage("Winter sale", [GERMAN, FRENCH]);
      const { page, project, projectId, sourcePath } = image;
      const german = await readVariant(projectId, GERMAN);
      const french = await readVariant(projectId, FRENCH);
      await openContentEditor(page, project, sourcePath);
      await approveImage(page, image, FRENCH);
      const sourceChanged = (locale: string) =>
        galleryCard(page, locale).getByText(uiText(contentEditorSourceChangedMessages.badge), {
          exact: true,
        });
      const sendSource = (text: string) =>
        uploadSourceFile(
          image.secret,
          projectId,
          sourcePath,
          pngWithText(text, { width: 320, height: 180, color: [38, 92, 160] }),
          "banner.png",
        );

      await sendSource("Spring sale");
      await vi.waitFor(
        async () => expect(await readVariant(projectId, FRENCH)).toEqual(french),
        IMAGE_SAVED,
      );
      await openGallery(page, image);
      await sourceChanged(FRENCH).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await sourceChanged(GERMAN).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      expect(await readVariant(projectId, GERMAN)).toEqual(german);

      // Approving confirms the image as it is; another image replaces what was outdated.
      await openContentEditor(page, project, sourcePath);
      await applyLayoutPreset(page, "visual");
      await approveImage(page, image, FRENCH);
      await openGallery(page, image);
      await sourceChanged(GERMAN).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await sourceChanged(FRENCH).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
      await chooseEdit(page, GERMAN, imageEditMessages.removeBackground);
      const edited = await waitForNewImage(image, GERMAN, german.fileId);
      await expectShown(page, GERMAN, edited.fileId);
      await sourceChanged(GERMAN).waitFor({ state: "hidden", timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.comment
  it(
    "keeps the comments on an image with its language, with a reply and a resolved thread",
    async () => {
      const image = await provisionTranslatedImage("Buy one", [GERMAN, FRENCH]);
      const { page, project, sourcePath } = image;
      const question = "Is the price right for France?";
      const answer = "Yes, it is in euros";
      await openContentEditor(page, project, sourcePath);
      await openPanel(page, "comments");
      await postCommentOnOpen(page, question);
      await commentThread(page, question).waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      await replyAndResolve(page, question, answer);

      const readComments = () =>
        db
          .select({
            text: schema.projectTranslationComments.text,
            locale: schema.projectTranslationComments.targetLocale,
            fileId: schema.projectTranslationComments.repositorySourceFileId,
            keyId: schema.projectTranslationComments.translationKeyId,
            resolvedAt: schema.projectTranslationComments.resolvedAt,
          })
          .from(schema.projectTranslationComments)
          .where(eq(schema.projectTranslationComments.projectId, image.projectId))
          .orderBy(asc(schema.projectTranslationComments.createdAt));
      const [root, reply, ...others] = await readComments();
      expect(others).toEqual([]);
      const place = { locale: FRENCH, fileId: expect.any(String), keyId: null };
      expect(root).toEqual({ ...place, text: question, resolvedAt: expect.any(Date) });
      expect(reply).toEqual({ ...place, text: answer, resolvedAt: null });
      expect(reply!.fileId).toBe(root!.fileId);

      // Read from the server again, the resolved thread is still there.
      await openContentEditor(page, project, sourcePath);
      await openPanel(page, "comments");
      const thread = commentThread(page, question);
      await openResolvedThread(thread);
      await button(thread, threadMessages.reopen).waitFor({
        state: "visible",
        timeout: UI_TIMEOUT_MS,
      });
      await thread.getByText(answer, { exact: true }).waitFor({ timeout: UI_TIMEOUT_MS });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey document.image.roles
  it(
    "keeps people the project is shared with to their own languages, and translators from approving",
    async () => {
      const image = await provisionTranslatedImage("Open daily", [GERMAN, FRENCH]);
      const { page, project, projectId } = image;
      const adminAuthorization = await openMembersPage(page, image.identity);
      const german = await readVariant(projectId, GERMAN);
      const french = await readVariant(projectId, FRENCH);
      const germanContent = await readImage(page, project, german.fileId);
      await setProjectTeam(
        projectId,
        await createTeam(project.organizationId, `E2E Owner Team ${randomUUID().slice(0, 8)}`),
      );
      /** Shares French with a new member at this level, and signs them in on the page. */
      const signInWithFrench = async (role: "translator" | "reviewer") => {
        const person = await provisionWorkspaceMember(image.identity, role);
        await shareProjectWithPerson(adminAuthorization, project.organizationSlug, {
          projectId,
          workosUserId: person.workosUserId,
          locales: [FRENCH],
          role,
        });
        await page.context().clearCookies();
        await loginAsIdentity(page, person);
        return openMembersPage(page, person);
      };

      const translator = await signInWithFrench("translator");
      await openContentEditor(page, project, image.sourcePath);
      await chooseEdit(page, FRENCH, imageEditMessages.removeBackground);
      const edited = await waitForNewImage(image, FRENCH, french.fileId);
      expect(await readImageText(page, project, edited.fileId)).toBe("Background removed");
      expect((await setImageStatus(translator, image, FRENCH, "approved")).status).toBe(403);

      const theirGerman = { sourcePath: image.sourcePath, targetLocale: GERMAN };
      for (const answer of [
        await sendImage(page, project, "edit", backgroundEdit(image, GERMAN, germanContent)),
        await sendImage(page, project, "upload", {
          ...theirGerman,
          file: { name: "banner.png", mimeType: "image/png", buffer: germanContent },
        }),
      ]) {
        expect(answer).toEqual({ status: 403, error: "forbidden" });
      }
      expect((await requestImage(page, project, german.fileId)).status()).toBe(404);

      const reviewer = await signInWithFrench("reviewer");
      expect((await setImageStatus(reviewer, image, GERMAN, "approved")).status).toBe(403);
      await openContentEditor(page, project, image.sourcePath);
      await approveImage(page, image, FRENCH);
      expect(await readVariant(projectId, FRENCH)).toEqual({ ...edited, status: "approved" });
      expect(await readVariant(projectId, GERMAN)).toEqual(german);
    },
    TEST_TIMEOUT_MS,
  );
});

/** A Lottie animation with one line of text, complete enough for the editor to play. */
function animation(text: string) {
  const fixed = (k: number | number[]) => ({ a: 0, k });
  const style = { s: 20, f: "Arial", j: 0, tr: 0, lh: 24, ls: 0, fc: [0, 0, 0] };
  return {
    v: "5.9.0",
    fr: 24,
    ip: 0,
    op: 48,
    w: 320,
    h: 180,
    assets: [],
    fonts: { list: [{ fName: "Arial", fFamily: "Arial", fStyle: "Regular", ascent: 75 }] },
    layers: [
      {
        ty: 5,
        nm: "Caption",
        ind: 1,
        sr: 1,
        ip: 0,
        op: 48,
        st: 0,
        ks: {
          o: fixed(100),
          r: fixed(0),
          p: fixed([20, 90, 0]),
          a: fixed([0, 0, 0]),
          s: fixed([100, 100, 100]),
        },
        t: {
          d: { k: [{ s: { ...style, t: text }, t: 0 }] },
          p: {},
          m: { g: 1, a: fixed([0, 0]) },
          a: [],
        },
      },
    ],
  };
}

describe("translated animations", () => {
  useE2eBrowser();

  // @journey document.lottie
  it(
    "translates the text of a Lottie animation, plays both, and leaves the rest as it was",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { secret } = await createApiKey(page, admin);
      const project = await provisionNativeProjectFixture(admin, "Animation E2E", {
        targetLocales: [FRENCH],
      });
      const sourcePath = `animations/${randomUUID().slice(0, 8)}.json`;
      const file = await uploadSourceFile(
        secret,
        project.projectId,
        sourcePath,
        JSON.stringify(animation("Tap to start")),
      );
      const [string] = await waitForStrings(secret, project.projectId, sourcePath, 1);
      const job = await waitForFileJob(
        await startFileJob({
          secret,
          organizationId: project.organizationId,
          projectId: project.projectId,
          fileId: file.id,
          fileFormat: "json",
          sourceLocale: "en-US",
          targetLocales: [FRENCH],
        }),
      );
      expect(job).toMatchObject({ status: "succeeded", lastError: null });
      const text = `[${FRENCH}] Tap to start`;
      expect(await readTranslations(project.projectId)).toMatchObject({ [string!.key]: { text } });

      await openContentEditor(page, project, sourcePath);
      await page.getByText(text).first().waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      // The player draws each letter by itself, and names the whole line for screen readers.
      await openPanel(page, "visual");
      for (const { label, locale, shown } of [
        { label: lottieMessages.sourcePreview, locale: "en-US", shown: "Tap to start" },
        { label: lottieMessages.targetPreview, locale: FRENCH, shown: text },
      ]) {
        await page
          .getByRole("figure")
          .filter({ hasText: uiPattern(label) })
          .filter({ hasText: locale })
          .locator(`[aria-label="${shown}"]`)
          .waitFor({ state: "visible", timeout: UI_TIMEOUT_MS });
      }

      await openFilesPage(page, project, sourcePath);
      const { content } = await downloadTranslations(page, sourcePath, FRENCH);
      expect(JSON.parse(content.toString("utf8"))).toEqual(animation(text));
    },
    TEST_TIMEOUT_MS,
  );
});
