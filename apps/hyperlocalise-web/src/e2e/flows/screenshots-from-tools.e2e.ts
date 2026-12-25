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
 * Screenshots and design links that a developer's tools send: the public API and `hl screenshots`.
 * `screenshots.e2e.ts` and `screenshot-matching.e2e.ts` cover the same work on the Screenshots page.
 */
import { and, asc, eq } from "drizzle-orm";
import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { projectScreenshotEditModeMessages as editMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/screenshots/_components/project-screenshot-edit-mode.messages";
import { contentEditorKeyDetailsMessages } from "@/components/content-editor/intelligence/content-editor-key-details.messages";
import { db, schema } from "@/lib/database/client";
import { VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES } from "@/packages/strings/describing-strings/visual-context";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  openContentEditor,
  provisionEditorFixture,
  seedSourceFile,
  signInMember,
  type SeededString,
} from "../helpers/content-editor-fixture";
import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  type HlWorkspace,
  installHl,
  runHlReport,
} from "../helpers/hl-cli";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { moveToTeam, createTeam } from "../helpers/library-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  expectRefused,
  jsonRequest,
  publicApiJson,
  publicApiRequest,
} from "../helpers/public-api";
import {
  around,
  type Box,
  button,
  closeEditMode,
  expectCoverage,
  expectListed,
  type Line,
  link,
  openEditMode,
  openScreenshotsPage,
  readLinks,
  screenshotOf,
  type UploadFile,
} from "../helpers/screenshot-fixture";
import { openKeyDetails, readStringNote } from "../helpers/string-context-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;
const UI_TIMEOUT_MS = 30_000;

const CART = "Your cart";
const PAY = "Pay now";
const HELP = "Need help?";
const STRINGS = [
  { key: "checkout.cart", sourceText: CART },
  { key: "checkout.pay", sourceText: PAY },
  { key: "checkout.help", sourceText: HELP },
  { key: "checkout.terms", sourceText: "Terms and conditions" },
] as const satisfies SeededString[];

const CART_LINE: Line = { text: CART, at: [10, 10, 30, 6] };
const PAY_LINE: Line = { text: PAY, at: [10, 80, 20, 6] };
const HELP_LINE: Line = { text: HELP, at: [60, 80, 30, 6] };

const { projectVisualContextScreenshots: screenshots } = schema;

type Marker = { id: string; key: string; source: "auto" | "manual" };
type Screenshot = {
  id: string;
  name: string;
  status: string;
  width: number | null;
  height: number | null;
  imageUrl: string | null;
  source: string;
  markers: Marker[];
};
type Upload = { url: string; method: string; headers: Record<string, string[]> };

/** An administrator, signed in, a project of theirs with one file, and a key with every scope. */
async function provision() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const owner = await loginAsAdmin(page);
  const { project, file } = await provisionEditorFixture(owner, STRINGS);
  const { secret } = await createApiKey(page, owner);
  const path = `/v1/projects/${project.projectId}/screenshots`;
  return { page, owner, project, file, secret, path };
}

/** A box as the API takes it. */
function marker([left, top, width, height]: Box) {
  return { left, top, width, height };
}

/** What the API asks to know of an image before it is uploaded. */
function announce({ name, mimeType, buffer }: UploadFile) {
  return { filename: name, contentType: mimeType, byteSize: buffer.byteLength };
}

async function putImage(upload: Upload, content: Buffer) {
  const headers = Object.entries(upload.headers).flatMap(([name, values]) =>
    // `fetch` sets the host itself.
    name.toLowerCase() === "host" ? [] : values.map((value): [string, string] => [name, value]),
  );
  const response = await fetch(upload.url, {
    method: upload.method,
    headers,
    body: new Uint8Array(content),
  });
  expect(response.status, await response.text()).toBe(200);
}

/** Announces an image, which gives the address to upload it to. */
function createScreenshot(secret: string, path: string, file: UploadFile, body: object = {}) {
  return publicApiJson<{ screenshot: Screenshot; upload: Upload }>(
    secret,
    path,
    201,
    jsonRequest("POST", { ...announce(file), ...body }),
  );
}

/** Creates a screenshot, uploads its image and finalizes it. */
async function sendScreenshot(secret: string, path: string, file: UploadFile, body: object = {}) {
  const { screenshot, upload } = await createScreenshot(secret, path, file, body);
  await putImage(upload, file.buffer);
  const finalized = await publicApiJson<{ screenshot: Screenshot }>(
    secret,
    `${path}/${screenshot.id}/finalize`,
    200,
    jsonRequest("POST", {}),
  );
  return finalized.screenshot;
}

/** Finds a project's strings on a screenshot, and returns the markers this added. */
async function matchStrings(secret: string, screenshotPath: string) {
  const { match } = await publicApiJson<{ match: { id: string } }>(
    secret,
    `${screenshotPath}/matches`,
    202,
    jsonRequest("POST", {}),
  );
  return vi.waitFor(async () => {
    const run = await publicApiJson<{ match: { status: string; markers: Marker[] } }>(
      secret,
      `${screenshotPath}/matches/${match.id}`,
    );
    expect(run.match.status).toBe("completed");
    return run.match.markers;
  }, BACKGROUND_WORK);
}

/** Every screenshot of a project with the size of its image, by name. */
async function readScreenshots(projectId: string) {
  return db
    .select({
      id: screenshots.id,
      name: screenshots.name,
      status: screenshots.status,
      byteSize: schema.storedFiles.byteSize,
      storedFileId: screenshots.storedFileId,
    })
    .from(screenshots)
    .leftJoin(schema.storedFiles, eq(schema.storedFiles.id, screenshots.storedFileId))
    .where(eq(screenshots.projectId, projectId))
    .orderBy(asc(screenshots.name));
}

/** Runs `run` with an empty folder to use `hl` in, and removes the folder. */
async function inWorkspace(
  project: Parameters<typeof createHlWorkspace>[1],
  run: (workspace: HlWorkspace) => Promise<void>,
) {
  const workspace = await createHlWorkspace(CHECKOUT, project, {});
  try {
    await run(workspace);
  } finally {
    await workspace.remove();
  }
}

describe("screenshots sent with the public API", () => {
  useE2eBrowser();

  // @journey query.screenshot.api
  it(
    "shows in the app with its strings, takes changes to them, and keeps them on a new image",
    async () => {
      const { page, project, secret, path } = await provision();
      const { projectId } = project;
      const image = screenshotOf("checkout", [CART_LINE, PAY_LINE, HELP_LINE]);

      const sent = await sendScreenshot(secret, path, image, {
        name: "Checkout",
        markers: [{ key: "checkout.cart", marker: marker(CART_LINE.at) }],
      });
      expect(sent).toMatchObject({ status: "ready", source: "api", width: 800, height: 600 });
      const response = await fetch(sent.imageUrl!);
      expect(Buffer.from(await response.arrayBuffer()).equals(image.buffer)).toBe(true);
      expect(await readLinks(projectId)).toEqual([link("checkout.cart", "manual", CART_LINE.at)]);

      const screenshotPath = `${path}/${sent.id}`;
      const setMarkers = (markers: object[]) =>
        publicApiJson<{ markers: Marker[] }>(
          secret,
          `${screenshotPath}/markers`,
          200,
          jsonRequest("POST", { markers }),
        );
      const moved: Box = [12, 12, 28, 6];
      const { markers } = await setMarkers([
        { key: "checkout.cart", marker: marker(moved) },
        { key: "checkout.terms" },
      ]);
      expect(await readLinks(projectId)).toEqual([
        link("checkout.cart", "manual", moved),
        link("checkout.terms", "manual", null),
      ]);
      const terms = markers.find(({ key }) => key === "checkout.terms")!;
      const deleted = await publicApiRequest(secret, `${screenshotPath}/markers/${terms.id}`, {
        method: "DELETE",
      });
      expect(deleted.status).toBe(204);

      // Finding the strings adds the two that nobody placed. They wait for someone to accept them.
      const found = await matchStrings(secret, screenshotPath);
      expect(found.map(({ key, source }) => `${key} ${source}`).toSorted()).toEqual([
        "checkout.help auto",
        "checkout.pay auto",
      ]);
      const listForReview = async () => {
        const list = await publicApiJson<{ screenshots: Screenshot[] }>(
          secret,
          `${path}?needsReview=true`,
        );
        return list.screenshots.map(({ name }) => name);
      };
      expect(await listForReview()).toEqual(["Checkout"]);
      const pay = found.find(({ key }) => key === "checkout.pay")!;
      await publicApiJson(
        secret,
        `${screenshotPath}/markers/${pay.id}/accept`,
        200,
        jsonRequest("POST", {}),
      );
      const links = [
        link("checkout.cart", "manual", moved),
        link("checkout.help", "auto", around(HELP_LINE.at)),
        link("checkout.pay", "manual", around(PAY_LINE.at)),
      ];
      expect(await readLinks(projectId)).toEqual(links);

      const { coverage } = await publicApiJson<{ coverage: object }>(secret, `${path}/coverage`);
      expect(coverage).toMatchObject({
        branch: "main",
        totalStrings: 4,
        coveredStrings: 2,
        pendingStrings: 1,
        uncoveredStrings: 1,
      });
      await openScreenshotsPage(page, project);
      await expectListed(page, ["Checkout"]);
      await expectCoverage(page, 2, 4);
      const dialog = await openEditMode(page, "Checkout");
      await button(dialog, editMessages.acceptLabel, { key: "checkout.help" }).waitFor({
        timeout: UI_TIMEOUT_MS,
      });
      const boxes = dialog.getByTestId("image-lightbox-edit-layer").locator("[data-marker-id]");
      expect(await boxes.count()).toBe(3);
      await closeEditMode(dialog);

      const newImage = screenshotOf("checkout-new", [CART_LINE, PAY_LINE], [200, 40, 40]);
      const { replacement, upload } = await publicApiJson<{
        replacement: { id: string; filename: string };
        upload: Upload;
      }>(secret, `${screenshotPath}/replacement`, 201, jsonRequest("POST", announce(newImage)));
      const finalizePath = `${screenshotPath}/replacement/${replacement.id}/finalize`;
      const finalize = jsonRequest("POST", { filename: replacement.filename, relocate: false });
      await expectRefused(secret, finalizePath, finalize, 409, "screenshot_upload_missing");
      await putImage(upload, newImage.buffer);
      await publicApiJson(secret, finalizePath, 200, finalize);
      expect(await readScreenshots(projectId)).toMatchObject([
        { id: sent.id, name: "Checkout", byteSize: newImage.buffer.byteLength },
      ]);
      expect(await readLinks(projectId)).toEqual(links);
      // Finished once, it does not run again.
      await expectRefused(
        secret,
        finalizePath,
        finalize,
        409,
        "screenshot_replacement_already_applied",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.api
  it(
    "refuses an image that was not uploaded, is no image or is too large, and a marker out of place",
    async () => {
      const { owner, project, secret, path } = await provision();
      const { projectId } = project;
      const image = screenshotOf("checkout", [CART_LINE]);
      const finalize = jsonRequest("POST", {});

      const { screenshot, upload } = await createScreenshot(secret, path, image);
      const finalizePath = `${path}/${screenshot.id}/finalize`;
      await expectRefused(secret, finalizePath, finalize, 409, "screenshot_upload_missing");
      await putImage(upload, image.buffer);
      await publicApiJson(secret, finalizePath, 200, finalize);
      await expectRefused(secret, finalizePath, finalize, 409, "screenshot_not_pending");

      // The announced PNG turns out to be a text of the same size. It is thrown away.
      const fake = await createScreenshot(secret, path, image);
      await putImage(fake.upload, Buffer.alloc(image.buffer.byteLength, "a"));
      const fakePath = `${path}/${fake.screenshot.id}`;
      await expectRefused(
        secret,
        `${fakePath}/finalize`,
        finalize,
        415,
        "screenshot_invalid_image",
      );
      await expectRefused(secret, fakePath, undefined, 404, "screenshot_not_found");

      const create = (body: object) => jsonRequest("POST", { ...announce(image), ...body });
      const tooLarge = VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES + 1;
      const other = await provisionNativeProjectFixture(owner, "Another project");
      const otherFile = await seedSourceFile(other, "locales/other.json", [
        { key: "other", sourceText: "Other" },
      ]);
      const outside = { key: "checkout.cart", marker: marker([80, 10, 30, 6]) };
      const foreign = { stringId: otherFile.keyIds.other };
      for (const [body, status, error] of [
        [{ byteSize: tooLarge }, 413, "screenshot_too_large"],
        [{ filename: "checkout.gif", contentType: "image/gif" }, 400, "invalid_body"],
        [{ markers: [outside] }, 400, "invalid_body"],
        [{ markers: [foreign] }, 404, "string_not_found"],
      ] as const) {
        await expectRefused(secret, path, create(body), status, error);
      }
      for (const [marked, status, error] of [
        [outside, 400, "invalid_body"],
        [foreign, 404, "string_not_found"],
      ] as const) {
        const init = jsonRequest("POST", { markers: [marked] });
        await expectRefused(secret, `${path}/${screenshot.id}/markers`, init, status, error);
      }

      expect((await readScreenshots(projectId)).map(({ id }) => id)).toEqual([screenshot.id]);
      expect(await readLinks(projectId)).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.api
  it(
    "takes no change from a key that may only read, or whose owner may not change the project",
    async () => {
      const { page, owner, project, secret, path } = await provision();
      const { projectId } = project;
      const image = screenshotOf("checkout", [CART_LINE]);
      const cart = { key: "checkout.cart", marker: marker(CART_LINE.at) };
      const sent = await sendScreenshot(secret, path, image, { name: "Checkout", markers: [cart] });
      const figma = `/v1/projects/${projectId}/figma-attachments`;
      const changes = [
        [path, jsonRequest("POST", announce(image))],
        [`${path}/${sent.id}/markers`, jsonRequest("POST", { markers: [cart] })],
        [`${path}/${sent.id}/markers/${sent.markers[0]!.id}`, { method: "DELETE" }],
        [`${path}/${sent.id}/matches`, jsonRequest("POST", {})],
        [`${path}/${sent.id}/replacement`, jsonRequest("POST", announce(image))],
        [`${path}/${sent.id}`, { method: "DELETE" }],
      ] as const;
      const design = jsonRequest("POST", { url: "https://www.figma.com/design/AbC123/Checkout" });

      const readOnly = await createApiKey(page, owner, ["files:read"]);
      // A translator whose team works on French only.
      const translator = await signInMember(page, owner, "translator");
      await db
        .update(schema.projects)
        .set({ owningTeamLocales: ["fr-FR"] })
        .where(eq(schema.projects.id, projectId));
      const french = await createApiKey(page, translator.identity);
      for (const [key, error] of [
        [readOnly.secret, "forbidden"],
        [french.secret, "locale_forbidden"],
      ] as const) {
        const list = await publicApiJson<{ screenshots: Screenshot[] }>(key, path);
        expect(list.screenshots.map(({ id }) => id)).toEqual([sent.id]);
        for (const [route, init] of changes) {
          await expectRefused(key, route, init, 403, error);
        }
        // Only the roles that manage a project's strings link them to a design.
        await expectRefused(key, figma, design, 403, "forbidden");
      }

      // A translator of another team, who has no way into this project.
      const outsider = await signInMember(page, owner, "translator");
      await moveToTeam(outsider.userId, await createTeam(project.organizationId, "Other team"));
      const outside = await createApiKey(page, outsider.identity);
      await expectRefused(outside.secret, path, undefined, 404, "project_not_found");

      expect(await readScreenshots(projectId)).toMatchObject([{ id: sent.id, status: "ready" }]);
      expect(await readLinks(projectId)).toEqual([link("checkout.cart", "manual", CART_LINE.at)]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.figma
  it(
    "links strings to a Figma frame, which the translator opens from the string",
    async () => {
      const { page, owner, project, file, secret } = await provision();
      const { projectId } = project;
      const path = `/v1/projects/${projectId}/figma-attachments`;
      const url = "https://www.figma.com/design/AbC123/Checkout?node-id=12-345";
      type Attachment = { id: string; url: string; nodeId: string; stringCount: number };

      const { figmaAttachment } = await publicApiJson<{ figmaAttachment: Attachment }>(
        secret,
        path,
        200,
        jsonRequest("POST", { url }),
      );
      expect(figmaAttachment).toMatchObject({ id: "AbC123.12-345", stringCount: 0 });
      const linked = await publicApiJson<{ linked: number }>(
        secret,
        `${path}/${figmaAttachment.id}/strings`,
        200,
        jsonRequest("POST", { keys: ["checkout.cart", "checkout.pay"] }),
      );
      expect(linked).toEqual({ linked: 2 });
      const list = await publicApiJson<{ figmaAttachments: Attachment[] }>(secret, path);
      expect(list.figmaAttachments).toMatchObject([{ id: figmaAttachment.id, stringCount: 2 }]);
      await expectRefused(
        secret,
        path,
        jsonRequest("POST", { url: "https://design.example.com/AbC123" }),
        400,
        "invalid_figma_url",
      );
      expect((await readStringNote(projectId, "checkout.cart"))!.designUrl).toBe(
        figmaAttachment.url,
      );
      expect((await readStringNote(projectId, "checkout.help"))!.designUrl).toBeNull();

      await signInMember(page, owner, "translator");
      await openContentEditor(page, project, file.sourcePath);
      await openKeyDetails(page, CART);
      const design = page.getByRole("link", {
        name: uiText(contentEditorKeyDetailsMessages.openDesign, { name: "figma.com" }),
        exact: true,
      });
      await design.waitFor({ timeout: UI_TIMEOUT_MS });
      expect(await design.getAttribute("href")).toBe(figmaAttachment.url);
    },
    TEST_TIMEOUT_MS,
  );
});

describe("screenshots sent with hl", () => {
  useE2eBrowser();

  beforeAll(() => installHl(CHECKOUT), CLI_INSTALL_TIMEOUT_MS);

  // @journey query.screenshot.cli
  it(
    "uploads a folder, and the next run sends only the images that changed",
    async () => {
      const { page, project, secret, path } = await provision();
      const { projectId } = project;
      const upload = ["screenshots", "upload", "shots/**/*.png", "--output", "json"];
      const cart = screenshotOf("cart", [CART_LINE]);
      const pay = screenshotOf("pay", [PAY_LINE]);

      await inWorkspace(project, async (workspace) => {
        await workspace.write("shots/cart.png", cart.buffer);
        await workspace.write(
          "shots/cart.markers.json",
          JSON.stringify({
            markers: [{ key: "checkout.cart", marker: marker(CART_LINE.at) }],
          }),
        );
        await workspace.write("shots/checkout/pay.png", pay.buffer);
        expect(await runHlReport(workspace, secret, upload)).toMatchObject({
          complete: true,
          created: 2,
          replaced: 0,
          failed: 0,
        });
        const first = await readScreenshots(projectId);
        expect(first).toMatchObject([
          { name: "cart", status: "ready", byteSize: cart.buffer.byteLength },
          { name: "checkout/pay", status: "ready", byteSize: pay.buffer.byteLength },
        ]);
        const links = [link("checkout.cart", "manual", CART_LINE.at, { screenshot: "cart" })];
        expect(await readLinks(projectId)).toEqual(links);

        const newCart = screenshotOf("cart", [CART_LINE, HELP_LINE], [200, 40, 40]);
        await workspace.write("shots/cart.png", newCart.buffer);
        expect(await runHlReport(workspace, secret, upload)).toMatchObject({
          complete: true,
          created: 0,
          replaced: 1,
          unchanged: 1,
          results: [
            { path: "shots/cart.png", action: "replaced", screenshotId: first[0]!.id },
            { path: "shots/checkout/pay.png", action: "unchanged", screenshotId: first[1]!.id },
          ],
        });
        const second = await readScreenshots(projectId);
        expect(second).toMatchObject([
          { id: first[0]!.id, byteSize: newCart.buffer.byteLength },
          { id: first[1]!.id, storedFileId: first[1]!.storedFileId },
        ]);
        expect(second[0]!.storedFileId).not.toBe(first[0]!.storedFileId);
        expect(await readLinks(projectId)).toEqual(links);

        const coverage = ["screenshots", "coverage", "--output", "json"];
        expect(await runHlReport(workspace, secret, coverage)).toMatchObject({
          totalStrings: 4,
          coveredStrings: 1,
        });
        expect(await workspace.run(secret, [...coverage, "--min-covered", "50"])).toMatchObject({
          exitCode: 1,
          stderr: expect.stringContaining("25.0%"),
        });
      });

      await openScreenshotsPage(page, project);
      await expectListed(page, ["cart", "checkout/pay"], { anyOrder: true });
      await expectCoverage(page, 1, 4);
      const { screenshots: listed } = await publicApiJson<{ screenshots: Screenshot[] }>(
        secret,
        path,
      );
      expect(listed).toHaveLength(2);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey query.screenshot.cli
  it(
    "names the images of a folder it cannot send, and sends the others",
    async () => {
      const { project, secret } = await provision();
      await inWorkspace(project, async (workspace) => {
        await workspace.write("shots/cart.png", screenshotOf("cart", [CART_LINE]).buffer);
        await workspace.write("shots/empty.png", "");
        await workspace.write(
          "shots/large.png",
          Buffer.alloc(VISUAL_CONTEXT_SCREENSHOT_MAX_BYTES + 1),
        );
        await workspace.write("shots/notes.png", "Not an image");
        await workspace.write("shots/pay.png", screenshotOf("pay", [PAY_LINE]).buffer);

        const { exitCode, stdout, stderr } = await workspace.run(secret, [
          "screenshots",
          "upload",
          "shots/*.png",
        ]);
        expect(exitCode).toBe(1);
        expect(stdout).toContain("created=2 replaced=0 unchanged=0 failed=3");
        for (const name of ["empty", "large", "notes"]) {
          expect(stderr).toContain(`shots/${name}.png`);
        }
        expect(stderr).not.toContain("shots/cart.png");
      });
      const ready = await db
        .select({ name: screenshots.name })
        .from(screenshots)
        .where(and(eq(screenshots.projectId, project.projectId), eq(screenshots.status, "ready")))
        .orderBy(asc(screenshots.name));
      expect(ready).toEqual([{ name: "cart" }, { name: "pay" }]);
    },
    TEST_TIMEOUT_MS,
  );
});
