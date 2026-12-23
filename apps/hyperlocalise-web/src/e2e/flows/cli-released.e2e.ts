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
 * Releases of `hl` that people still have must keep working with the web app's `/api/v1` routes.
 * `cli.e2e.ts` covers the CLI of this checkout.
 *
 * Releases before 1.18.0 read a pulled string file as flat JSON, so they cannot pull nested JSON,
 * YAML and other formats. The first test uses only what they can pull.
 */
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveTranslation,
  editorRow,
  openContentEditor,
  SAVED,
  typeTranslation,
} from "../helpers/content-editor-fixture";
import { markdownDocument } from "../helpers/document-fixture";
import { readFileStrings, readVisibleSourceTexts } from "../helpers/file-settings";
import {
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  type HlVersion,
  type HlWorkspace,
  installHl,
  OLDER_API_RELEASE,
  SOURCE_FORMAT_RELEASE,
  type SyncedFile,
} from "../helpers/hl-cli";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import { readSourceFiles, translateFileAndWait } from "../helpers/project-files";
import { BACKGROUND_WORK, createApiKey } from "../helpers/public-api";

const PUSH = ["sync", "push", "--output", "json"];
/** These releases have no option for approved translations only: a pull takes the others as well. */
const PULL = ["sync", "pull", "--output", "json"];

const STRINGS_PATH = "locales/en-US.json";
const FRENCH_STRINGS_PATH = "locales/fr-FR.json";
const GUIDE_PATH = "docs/guide.md";
const FRENCH_GUIDE_PATH = "docs/fr-FR/guide.md";
const STRINGS_FILE: SyncedFile = { from: STRINGS_PATH, to: "locales/{{target}}.json" };
const GUIDE_FILE: SyncedFile = { from: GUIDE_PATH, to: "docs/{{target}}/guide.md" };

const TEST_TIMEOUT_MS = 480_000;
/** What the AI mock writes for a text. */
const machine = (source: string) => `[fr-FR] ${source}`;

/** Waits until a pushed file's import wrote these strings, in file order. */
async function waitForSourceTexts(projectId: string, path: string, expected: readonly string[]) {
  await vi.waitFor(async () => {
    expect(await readVisibleSourceTexts(projectId, path)).toEqual(expected);
  }, BACKGROUND_WORK);
}

/** Has AI translate a pushed file, which must work. */
async function translate(project: NativeProjectFixture, path: string) {
  const jobs = await translateFileAndWait(getE2ePage(), project, path);
  expect(jobs.map(({ status }) => status)).toEqual(["succeeded"]);
}

/** Runs a push or a pull that must work, and returns its report. */
async function sync(workspace: HlWorkspace, apiKey: string, args: string[]) {
  const result = await workspace.run(apiKey, args);
  // Compared with stderr, so a failed run shows its reason.
  expect(result).toMatchObject({ exitCode: 0, stderr: "" });
  return JSON.parse(result.stdout) as Record<string, unknown>;
}

async function readText(workspace: HlWorkspace, path: string) {
  return (await workspace.read(path)).toString("utf8");
}

async function expectNoFile(workspace: HlWorkspace, path: string) {
  await expect(workspace.read(path)).rejects.toMatchObject({ code: "ENOENT" });
}

async function signInWithProject(namePrefix: string) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, namePrefix);
  return { page, identity, project };
}

describe("released hl CLIs", () => {
  useE2eBrowser();

  beforeAll(async () => {
    const versions: HlVersion[] = [OLDER_API_RELEASE, SOURCE_FORMAT_RELEASE];
    for (const version of versions) {
      await installHl(version);
    }
  }, CLI_INSTALL_TIMEOUT_MS);

  it(
    `${OLDER_API_RELEASE} pushes strings and a document, and pulls their translations`,
    async () => {
      const { page, identity, project } = await signInWithProject("Older CLI E2E");
      const { projectId } = project;
      const { secret } = await createApiKey(page, identity);

      const strings = { cart: "Your cart", welcome: "Welcome back, {name}" };
      const stringsFile = `${JSON.stringify(strings, null, 2)}\n`;
      const paragraphs = ["Welcome to the café", "Every bag is waterproof"];
      const guideFile = markdownDocument(paragraphs);
      const workspace = await createHlWorkspace(
        OLDER_API_RELEASE,
        project,
        { [STRINGS_PATH]: stringsFile, [GUIDE_PATH]: guideFile },
        [STRINGS_FILE, GUIDE_FILE],
      );
      try {
        expect(await sync(workspace, secret, PUSH)).toEqual({
          action: "push",
          complete: true,
          plannedFiles: 2,
          uploadedFiles: 2,
          failedItems: 0,
          dryRun: false,
        });
        await waitForSourceTexts(projectId, STRINGS_PATH, Object.values(strings));
        await waitForSourceTexts(projectId, GUIDE_PATH, paragraphs);
        const sourceFiles = await readSourceFiles(projectId);
        expect(sourceFiles.map(({ sourcePath }) => sourcePath)).toEqual([GUIDE_PATH, STRINGS_PATH]);

        // Before the translation, strings come as their source text. A document has no file yet.
        const pulled = { action: "pull", complete: true, plannedFiles: 2, dryRun: false };
        expect(await sync(workspace, secret, PULL)).toEqual({
          ...pulled,
          downloaded: 1,
          skipped: 1,
        });
        expect(JSON.parse(await readText(workspace, FRENCH_STRINGS_PATH))).toEqual(strings);
        await expectNoFile(workspace, FRENCH_GUIDE_PATH);

        await translate(project, STRINGS_PATH);
        await translate(project, GUIDE_PATH);
        await openContentEditor(page, project, STRINGS_PATH);
        const cart = editorRow(page, strings.cart);
        await typeTranslation(page, cart, "Votre panier");
        await approveTranslation(cart);
        await vi.waitFor(async () => {
          const saved = await readFileStrings(projectId, STRINGS_PATH);
          expect(saved).toMatchObject({
            cart: { text: "Votre panier", status: "approved" },
            welcome: { text: machine(strings.welcome), status: "needs_review" },
          });
        }, SAVED);

        expect(await sync(workspace, secret, PULL)).toEqual({
          ...pulled,
          downloaded: 2,
          skipped: 0,
        });
        expect(JSON.parse(await readText(workspace, FRENCH_STRINGS_PATH))).toEqual({
          cart: "Votre panier",
          welcome: machine(strings.welcome),
        });
        expect(await readText(workspace, FRENCH_GUIDE_PATH)).toBe(
          markdownDocument(paragraphs.map(machine)),
        );
        expect(await readText(workspace, STRINGS_PATH)).toBe(stringsFile);
        expect(await readText(workspace, GUIDE_PATH)).toBe(guideFile);
      } finally {
        await workspace.remove();
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(
    `${SOURCE_FORMAT_RELEASE} pushes nested JSON and pulls it in the same format`,
    async () => {
      const { page, identity, project } = await signInWithProject("Released CLI nested E2E");
      const { projectId } = project;
      const { secret } = await createApiKey(page, identity);

      const texts = ["Welcome back, {name}", "Collect it at the café"] as const;
      // Written by hand: the keys are not in alphabetical order, and one value is not text.
      const nestedFile = ([welcome, pickup]: readonly string[]) => `{
  "welcome": "${welcome}",
  "cart": {
    "pickup": "${pickup}"
  },
  "taxRate": 1.50
}
`;
      const workspace = await createHlWorkspace(SOURCE_FORMAT_RELEASE, project, {
        [STRINGS_PATH]: nestedFile(texts),
      });
      try {
        expect(await sync(workspace, secret, PUSH)).toMatchObject({
          complete: true,
          uploadedFiles: 1,
          failedItems: 0,
        });
        await waitForSourceTexts(projectId, STRINGS_PATH, texts);
        await translate(project, STRINGS_PATH);

        expect(await sync(workspace, secret, PULL)).toMatchObject({
          complete: true,
          downloaded: 1,
          skipped: 0,
          missing: 0,
        });
        expect(await readText(workspace, FRENCH_STRINGS_PATH)).toBe(nestedFile(texts.map(machine)));
      } finally {
        await workspace.remove();
      }
    },
    TEST_TIMEOUT_MS,
  );

  it(`${OLDER_API_RELEASE} is refused with an unknown key, and may not push with a read-only one`, async () => {
    const { page, identity, project } = await signInWithProject("Older CLI keys E2E");
    const { secret: readOnly } = await createApiKey(page, identity, ["files:read"]);

    const workspace = await createHlWorkspace(OLDER_API_RELEASE, project, {
      [STRINGS_PATH]: '{"welcome":"Welcome"}',
    });
    try {
      const unknown = `hl_${randomUUID()}`;
      const refusals = [
        { apiKey: unknown, args: PUSH, status: 401 },
        { apiKey: unknown, args: PULL, status: 401 },
        { apiKey: readOnly, args: PUSH, status: 403 },
      ];
      for (const { apiKey, args, status } of refusals) {
        const result = await workspace.run(apiKey, args);
        expect(result.exitCode).toBe(1);
        expect(result.stderr).toContain(`hyperlocalise api returned ${status}`);
        expect(JSON.parse(result.stdout)).toMatchObject({ complete: false });
      }
      expect(await readSourceFiles(project.projectId)).toEqual([]);

      // The read-only key may pull. The project has no such file, which this release skips.
      expect(await sync(workspace, readOnly, PULL)).toMatchObject({
        complete: true,
        downloaded: 0,
        skipped: 1,
      });
      await expectNoFile(workspace, FRENCH_STRINGS_PATH);
    } finally {
      await workspace.remove();
    }
  }, 120_000);
});
