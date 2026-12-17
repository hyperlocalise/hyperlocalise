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
import { randomUUID } from "node:crypto";

import { beforeAll, describe, expect, it, vi } from "vite-plus/test";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  approveAllTranslations,
  editorRow,
  openContentEditor,
  readTranslations,
  saveDraft,
  SAVED,
} from "../helpers/content-editor-fixture";
import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  type HlVersion,
  type HlWorkspace,
  installHl,
} from "../helpers/hl-cli";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { readSourceFiles, translateFileInBrowser } from "../helpers/project-files";
import { BACKGROUND_WORK, createApiKey, waitForStrings } from "../helpers/public-api";

const SOURCE_PATH = "locales/en-US.json";
const FRENCH_PATH = "locales/fr-FR.json";
/** The last release that uploads to the web app's older `/api/v1` routes, not to public-api. */
const RELEASED_VERSION = "1.15.1";
const VERSIONS: HlVersion[] = [CHECKOUT, RELEASED_VERSION];
const PUSH = ["sync", "push", "--output", "json"];
/** Without the flag, a pull also writes translations that nobody has approved. */
const PULL_APPROVED = ["sync", "pull", "--approved-only", "--output", "json"];
const CHECK = ["check", "--format", "json"];

/** Nested keys, a placeholder, an accent and a value that is not text. */
const SOURCE_FILE = `{
  "welcome": "Welcome back, {name}",
  "cart": {
    "terms": "Terms & conditions",
    "pickup": "Collect it at the café"
  },
  "taxRate": 1.50
}
`;
const SOURCE_STRINGS = {
  welcome: "Welcome back, {name}",
  "cart.terms": "Terms & conditions",
  "cart.pickup": "Collect it at the café",
};
const EDITED_TEXT = "Conditions générales";
/** Written by hand, not worked out from the source file, so the test also checks the format. */
const APPROVED_FRENCH_FILE = `{
  "welcome": "[fr-FR] Welcome back, {name}",
  "cart": {
    "terms": "Conditions générales",
    "pickup": "[fr-FR] Collect it at the café"
  },
  "taxRate": 1.50
}
`;

async function expectFile(workspace: HlWorkspace, path: string, expected: string) {
  const content = await workspace.read(path);
  // The text first, for a readable difference. Reading bytes as text can hide one.
  expect(content.toString("utf8")).toBe(expected);
  expect(content.equals(Buffer.from(expected))).toBe(true);
}

/** Pulls the approved French file, which the stack must have. */
async function pullApproved(workspace: HlWorkspace, apiKey: string) {
  const pull = await workspace.run(apiKey, PULL_APPROVED);
  // Compared with stderr, so a failed pull shows its reason.
  expect(pull).toMatchObject({ exitCode: 0, stderr: "" });
  expect(JSON.parse(pull.stdout)).toMatchObject({
    action: "pull",
    complete: true,
    plannedFiles: 1,
    downloaded: 1,
    skipped: 0,
    missing: 0,
  });
}

describe("hl CLI", () => {
  useE2eBrowser();

  beforeAll(async () => {
    for (const version of VERSIONS) {
      await installHl(version);
    }
  }, CLI_INSTALL_TIMEOUT_MS);

  it.each(VERSIONS)(
    "%s pushes a source file, and its strings are imported",
    async (version) => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const project = await provisionNativeProjectFixture(identity, "CLI push E2E");
      const { secret } = await createApiKey(page, identity);

      const suffix = randomUUID().slice(0, 8);
      const source = { welcome: `Welcome back ${suffix}`, signOut: `Sign out ${suffix}` };
      const workspace = await createHlWorkspace(version, project, {
        [SOURCE_PATH]: JSON.stringify(source),
      });
      try {
        if (version !== CHECKOUT) {
          expect((await workspace.run(secret, ["version"])).stdout).toBe(`hl: ${version}\n`);
        }
        const push = await workspace.run(secret, PUSH);
        // Compared with stderr, so a failed push shows its reason.
        expect(push).toMatchObject({ exitCode: 0, stderr: "" });
        expect(JSON.parse(push.stdout)).toMatchObject({
          action: "push",
          complete: true,
          plannedFiles: 1,
          uploadedFiles: 1,
          failedItems: 0,
          dryRun: false,
        });
      } finally {
        await workspace.remove();
      }

      const strings = await waitForStrings(secret, project.projectId, SOURCE_PATH, 2);
      const imported = Object.fromEntries(strings.map((item) => [item.key, item.sourceText]));
      expect(imported).toEqual(source);
    },
    240_000,
  );

  it("pulls a pushed file's approved translations, and they pass the check", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "CLI loop E2E");
    const { projectId } = project;
    const { secret } = await createApiKey(page, identity);
    const stringCount = Object.keys(SOURCE_STRINGS).length;

    const workspace = await createHlWorkspace(CHECKOUT, project, { [SOURCE_PATH]: SOURCE_FILE });
    try {
      expect(await workspace.run(secret, PUSH)).toMatchObject({ exitCode: 0, stderr: "" });
      const strings = await waitForStrings(secret, projectId, SOURCE_PATH, stringCount);
      const imported = Object.fromEntries(strings.map((item) => [item.key, item.sourceText]));
      expect(imported).toEqual(SOURCE_STRINGS);

      await translateFileInBrowser(page, project, SOURCE_PATH);
      // The AI mock puts the target language in front of the source text.
      const translated = Object.fromEntries(
        Object.entries(SOURCE_STRINGS).map(([key, text]) => [
          key,
          { text: `[fr-FR] ${text}`, status: "needs_review" },
        ]),
      );
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId)).toEqual(translated);
      }, BACKGROUND_WORK);

      // Nothing is approved yet, so the file keeps the source text and the check refuses it.
      await pullApproved(workspace, secret);
      await expectFile(workspace, FRENCH_PATH, SOURCE_FILE);
      const earlyCheck = await workspace.run(secret, CHECK);
      expect(earlyCheck.exitCode).toBe(1);
      expect(JSON.parse(earlyCheck.stdout).summary).toMatchObject({
        total: stringCount,
        byCheck: { same_as_source: stringCount },
      });

      await openContentEditor(page, project, SOURCE_PATH);
      await saveDraft(page, editorRow(page, SOURCE_STRINGS["cart.terms"]), EDITED_TEXT);
      await vi.waitFor(async () => {
        expect(await readTranslations(projectId)).toEqual({
          ...translated,
          "cart.terms": { text: EDITED_TEXT, status: "draft" },
        });
      }, SAVED);
      await approveAllTranslations(page, projectId, stringCount);

      await pullApproved(workspace, secret);
      await expectFile(workspace, FRENCH_PATH, APPROVED_FRENCH_FILE);
      await expectFile(workspace, SOURCE_PATH, SOURCE_FILE);
      const check = await workspace.run(secret, CHECK);
      expect(check).toMatchObject({ exitCode: 0, stderr: "" });
      expect(JSON.parse(check.stdout).summary.total).toBe(0);
    } finally {
      await workspace.remove();
    }
  }, 420_000);

  it("fails with an unknown key and uploads nothing", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "CLI unknown key E2E");

    const workspace = await createHlWorkspace(CHECKOUT, project, {
      [SOURCE_PATH]: '{"welcome":"Welcome"}',
    });
    try {
      const push = await workspace.run(`hl_${randomUUID()}`, PUSH);
      expect(push.exitCode).toBe(1);
      expect(push.stderr).toContain("hyperlocalise api returned 401");
      expect(JSON.parse(push.stdout)).toMatchObject({
        complete: false,
        uploadedFiles: 0,
        failedItems: 1,
      });
    } finally {
      await workspace.remove();
    }
    expect(await readSourceFiles(project.projectId)).toEqual([]);
  }, 120_000);
});
