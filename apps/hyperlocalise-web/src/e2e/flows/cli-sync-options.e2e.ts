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
 * What a pipeline does with `hl sync` beyond a plain push and pull: work on a version branch, bring
 * translations it already has, preview a run, choose what a pull writes and build a zip.
 * `cli.e2e.ts` covers the plain push and pull.
 */
import { randomUUID } from "node:crypto";

import { and, eq, inArray } from "drizzle-orm";
import JSZip from "jszip";
import { beforeAll, describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  readTranslations,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import {
  CHECKOUT,
  CLI_INSTALL_TIMEOUT_MS,
  createHlWorkspace,
  type HlWorkspace,
  installHl,
  runHlReport,
  type SyncedFile,
} from "../helpers/hl-cli";
import {
  type NativeProjectFixture,
  provisionNativeProjectFixture,
} from "../helpers/issue-sheet-fixture";
import {
  createBranch,
  readBranchContent,
  readHiddenKeys,
  readStringRows,
  readStrings,
} from "../helpers/project-branches";
import { readSourceFiles, waitForImport } from "../helpers/project-files";
import { createApiKey } from "../helpers/public-api";
import { downloadZip, readBuild } from "../helpers/zip-download";

/** Several pushes, each with background imports. */
const TEST_TIMEOUT_MS = 420_000;
const FRENCH = "fr-FR";
const GERMAN = "de-DE";
const JAPANESE = "ja-JP";
const MAIN = "main";

const JSON_REPORT = ["--output", "json"];
const PUSH = ["sync", "push", ...JSON_REPORT];
const PUSH_TRANSLATIONS = [...PUSH, "--translations", "--wait", "--wait-timeout", "50s"];
const PULL = ["sync", "pull", ...JSON_REPORT];
const BUILD = ["sync", "build", ...JSON_REPORT];

const CART = "cart/en-US.json";
const FOOTER = "footer/en-US.json";
const CART_FILE: SyncedFile = { from: CART, to: "cart/{{target}}.json" };
const FOOTER_FILE: SyncedFile = { from: FOOTER, to: "footer/{{target}}.json" };

const CART_SOURCE = { title: "Your cart", pay: "Pay now", help: "Need a hand?" };
const CART_FRENCH = { title: "Votre panier", pay: "Payer", help: "Besoin d'aide ?" };
const CART_GERMAN = { title: "Ihr Warenkorb", pay: "Jetzt zahlen", help: "Brauchen Sie Hilfe?" };
const FOOTER_SOURCE = { terms: "Terms of sale", contact: "Contact us" };

type Strings = Record<string, string>;
type Status = "approved" | "needs_review";

const json = (strings: Strings) => `${JSON.stringify(strings, null, 2)}\n`;
const withStatus = (strings: Strings, status: Status) =>
  Object.fromEntries(Object.entries(strings).map(([key, text]) => [key, { text, status }]));

/** Signs in as a new admin with a project in these languages and a key with every scope. */
async function provisionProject(targetLocales: string[] = [FRENCH]) {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "CLI options E2E", {
    targetLocales,
  });
  const { secret } = await createApiKey(page, identity);
  return { page, identity, project, secret };
}

/** Runs `run` with a folder that holds these files, and removes the folder. */
async function inWorkspace(
  project: NativeProjectFixture,
  options: { files: Record<string, string>; synced: SyncedFile[]; targetLocales?: string[] },
  run: (workspace: HlWorkspace) => Promise<void>,
) {
  const { files, synced, targetLocales } = options;
  const workspace = await createHlWorkspace(CHECKOUT, project, files, synced, targetLocales);
  try {
    await run(workspace);
  } finally {
    await workspace.remove();
  }
}

/** Runs a push that must work, waits until each of these files is imported, and returns its report. */
async function pushAndWait(
  workspace: HlWorkspace,
  apiKey: string,
  { projectId }: NativeProjectFixture,
  paths: string[],
  { args = PUSH, branch }: { args?: string[]; branch?: string } = {},
) {
  let report: Record<string, unknown> = {};
  const push = async () => {
    report = await runHlReport(workspace, apiKey, args);
  };
  const waitForAll = paths.reduce<() => Promise<void>>(
    (upload, path) => () => waitForImport(projectId, path, branch, upload),
    push,
  );
  await waitForAll();
  return report;
}

/** Runs a command that must fail with this text on stderr, and returns its report. */
async function runRefused(workspace: HlWorkspace, apiKey: string, args: string[], reason: string) {
  const result = await workspace.run(apiKey, args);
  expect(result).toMatchObject({ exitCode: 1, stderr: expect.stringContaining(reason) });
  const report = JSON.parse(result.stdout) as Record<string, unknown>;
  expect(report).toMatchObject({ complete: false });
  return report;
}

/** Everything a push could change on `main`. */
async function readMain(projectId: string) {
  return {
    content: await readBranchContent(projectId, MAIN),
    rows: await readStringRows(projectId, MAIN),
  };
}

/** Approves the French translation of this string, as a reviewer would have before the push. */
async function approveInDatabase(projectId: string, key: string) {
  const { projectTranslationKeys: keys, projectTranslations: translations } = schema;
  const approved = await db
    .update(translations)
    .set({ status: "approved" })
    .where(
      and(
        eq(translations.targetLocale, FRENCH),
        inArray(
          translations.translationKeyId,
          db
            .select({ id: keys.id })
            .from(keys)
            .where(and(eq(keys.projectId, projectId), eq(keys.key, key))),
        ),
      ),
    )
    .returning({ id: translations.id });
  expect(approved).toHaveLength(1);
}

describe("hl sync options", () => {
  useE2eBrowser();

  beforeAll(() => installHl(CHECKOUT), CLI_INSTALL_TIMEOUT_MS);

  // @journey dev.branch
  it(
    "pushes to and pulls from a version branch only, and refuses a branch that does not exist",
    async () => {
      const { page, project, secret } = await provisionProject();
      const { projectId } = project;
      const branch = "feature/checkout";
      const files = { [CART]: json(CART_SOURCE) };
      await inWorkspace(project, { files, synced: [CART_FILE] }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART]);
        await seedTranslations(project, FRENCH, withStatus(CART_FRENCH, "approved"));
        await createBranch(page, project, branch);
        const main = await readMain(projectId);

        // The branch rewords one string, drops one and adds one, with a translation for the new one.
        const { title } = CART_SOURCE;
        const branchFile = json({ title, pay: "Pay the order", promo: "Add a code" });
        await workspace.write(CART, branchFile);
        await workspace.write("cart/fr-FR.json", json({ promo: "Ajouter un code" }));
        const args = [...PUSH_TRANSLATIONS, "--branch", branch];
        const push = await pushAndWait(workspace, secret, project, [CART], { args, branch });
        expect(push).toMatchObject({
          complete: true,
          uploadedFiles: 1,
          translations: [{ sourcePath: CART, locale: FRENCH, status: "imported" }],
        });
        const onBranch = {
          title: { sourceText: title, text: CART_FRENCH.title, status: "approved" },
          pay: { sourceText: "Pay the order", text: CART_FRENCH.pay, status: "needs_review" },
          help: { sourceText: CART_SOURCE.help, text: CART_FRENCH.help, status: "approved" },
          promo: { sourceText: "Add a code", text: "Ajouter un code", status: "needs_review" },
        };
        expect(await readStrings(projectId, branch)).toEqual(onBranch);
        expect(await readHiddenKeys(projectId, branch)).toEqual(["help"]);
        expect(await readMain(projectId)).toEqual(main);

        await runHlReport(workspace, secret, [...PULL, "--branch", branch]);
        const branchFiles = {
          [CART]: branchFile,
          "cart/fr-FR.json": json({
            title: CART_FRENCH.title,
            pay: CART_FRENCH.pay,
            promo: "Ajouter un code",
          }),
        };
        expect(await workspace.readAll()).toEqual(branchFiles);

        // Without the option, a pull reads `main`.
        await runHlReport(workspace, secret, PULL);
        const mainFiles = { [CART]: branchFile, "cart/fr-FR.json": json(CART_FRENCH) };
        expect(await workspace.readAll()).toEqual(mainFiles);

        const branchContent = await readBranchContent(projectId, branch);
        const unknown = ["--branch", "feature/unknown"];
        const push404 = await runRefused(
          workspace,
          secret,
          [...PUSH_TRANSLATIONS, ...unknown],
          "branch_not_found",
        );
        expect(push404).toMatchObject({ uploadedFiles: 0, failedItems: 1 });
        const pull404 = await runRefused(
          workspace,
          secret,
          [...PULL, ...unknown],
          'branch "feature/unknown" not found in the project',
        );
        expect(pull404).toMatchObject({ downloaded: 0 });
        await runRefused(workspace, secret, [...BUILD, ...unknown], "branch_not_found (HTTP 404)");
        expect(await workspace.readAll()).toEqual(mainFiles);
        expect(await readBranchContent(projectId, branch)).toEqual(branchContent);
        expect(await readMain(projectId)).toEqual(main);
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.local
  it(
    "brings local translations for review, and replaces approved ones only when asked to",
    async () => {
      const { project, secret } = await provisionProject([FRENCH, GERMAN]);
      const { projectId } = project;
      const files = {
        [CART]: json(CART_SOURCE),
        "cart/fr-FR.json": json(CART_FRENCH),
        // A string that is still in English is not a translation.
        "cart/de-DE.json": json({ ...CART_GERMAN, help: CART_SOURCE.help }),
      };
      const options = { files, synced: [CART_FILE], targetLocales: [FRENCH, GERMAN] };
      await inWorkspace(project, options, async (workspace) => {
        const imported = [
          { sourcePath: CART, locale: FRENCH, path: "cart/fr-FR.json", status: "imported" },
          { sourcePath: CART, locale: GERMAN, path: "cart/de-DE.json", status: "imported" },
        ];
        expect(await runHlReport(workspace, secret, PUSH_TRANSLATIONS)).toMatchObject({
          complete: true,
          uploadedFiles: 1,
          failedItems: 0,
          translations: imported,
        });
        // `--wait` returned, so the translations must be there.
        expect(await readTranslations(projectId)).toEqual(withStatus(CART_FRENCH, "needs_review"));
        const { help: _help, ...german } = withStatus(CART_GERMAN, "needs_review");
        expect(await readTranslations(projectId, GERMAN)).toEqual(german);
        expect(await workspace.readAll()).toEqual(files);

        await approveInDatabase(projectId, "title");
        const changed = { ...CART_FRENCH, title: "Mon panier", pay: "Régler" };
        await workspace.write("cart/fr-FR.json", json(changed));
        await runHlReport(workspace, secret, PUSH_TRANSLATIONS);
        expect(await readTranslations(projectId)).toEqual({
          ...withStatus(changed, "needs_review"),
          title: { text: CART_FRENCH.title, status: "approved" },
        });

        await runHlReport(workspace, secret, [
          ...PUSH_TRANSLATIONS,
          "--overwrite-approved",
          "--import-status",
          "approve_changed",
        ]);
        // Only the text this push changed is approved.
        expect(await readTranslations(projectId)).toEqual({
          ...withStatus(changed, "needs_review"),
          title: { text: changed.title, status: "approved" },
        });
        expect(await readTranslations(projectId, GERMAN)).toEqual(german);
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.local
  it(
    "saves a developer's translations for review, and takes nothing from a translator",
    async () => {
      const { page, identity, project, secret } = await provisionProject();
      const { projectId } = project;
      const files = { [CART]: json(CART_SOURCE) };
      await inWorkspace(project, { files, synced: [CART_FILE] }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART]);
        await seedTranslations(project, FRENCH, {
          title: { text: CART_FRENCH.title, status: "approved" },
        });
        await workspace.write("cart/fr-FR.json", json({ ...CART_FRENCH, title: "Mon panier" }));

        const { identity: developer } = await signInMember(page, identity, "developer");
        const { secret: developerKey } = await createApiKey(page, developer);
        const overwrite = [...PUSH_TRANSLATIONS, "--overwrite-approved"];
        const refused = await runRefused(
          workspace,
          developerKey,
          overwrite,
          "overwrite_approved_forbidden (HTTP 403)",
        );
        expect(refused).toMatchObject({
          uploadedFiles: 1,
          failedItems: 1,
          translations: [{ sourcePath: CART, locale: FRENCH, status: "failed" }],
        });
        const approvedTitle = { text: CART_FRENCH.title, status: "approved" };
        expect(await readTranslations(projectId)).toEqual({ title: approvedTitle });

        // Asked to approve, their import still waits for a reviewer.
        await runHlReport(workspace, developerKey, [
          ...PUSH_TRANSLATIONS,
          "--import-status",
          "approved",
        ]);
        expect(await readTranslations(projectId)).toEqual({
          ...withStatus(CART_FRENCH, "needs_review"),
          title: approvedTitle,
        });

        const { identity: translator } = await signInMember(page, identity, "translator");
        const { secret: translatorKey } = await createApiKey(page, translator);
        const before = await readMain(projectId);
        await workspace.write(CART, json({ ...CART_SOURCE, pay: "Pay the order" }));
        await workspace.write("cart/fr-FR.json", json({ help: "Une question ?" }));
        for (const args of [PUSH, PUSH_TRANSLATIONS]) {
          const report = await runRefused(
            workspace,
            translatorKey,
            args,
            "hyperlocalise api returned 403",
          );
          expect(report).toMatchObject({ uploadedFiles: 0, failedItems: 1 });
          expect(report).not.toHaveProperty("translations");
        }
        expect(await readMain(projectId)).toEqual(before);
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.push
  it(
    "changes nothing on a second push of the same files, and then only the strings that changed",
    async () => {
      const { project, secret } = await provisionProject();
      const { projectId } = project;
      const files = {
        [CART]: json(CART_SOURCE),
        "cart/fr-FR.json": json(CART_FRENCH),
        [FOOTER]: json(FOOTER_SOURCE),
      };
      const synced = [CART_FILE, FOOTER_FILE];
      await inWorkspace(project, { files, synced }, async (workspace) => {
        const push = () =>
          pushAndWait(workspace, secret, project, [CART, FOOTER], { args: PUSH_TRANSLATIONS });
        // Without the version of the string itself: every push records the new file version there.
        const readRows = async () =>
          (await readStringRows(projectId, MAIN)).map(({ version: _version, ...row }) => row);
        await push();
        const first = await readRows();
        expect(first.map(({ key }) => key)).toEqual(["contact", "help", "pay", "terms", "title"]);

        // The rows have their translation's version, so equal translations were not written again.
        expect(await push()).toMatchObject({ complete: true, uploadedFiles: 2 });
        expect(await readRows()).toEqual(first);

        await workspace.write(CART, json({ ...CART_SOURCE, pay: "Pay the order" }));
        await push();
        const second = await readRows();
        const others = (rows: typeof first) => rows.filter(({ key }) => key !== "pay");
        expect(others(second)).toEqual(others(first));
        expect(second.find(({ key }) => key === "pay")).toMatchObject({
          sourceText: "Pay the order",
          text: CART_FRENCH.pay,
          status: "needs_review",
        });
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.dry
  it(
    "previews a push and a pull without changing the platform or the folder",
    async () => {
      const { project, secret } = await provisionProject();
      const { projectId } = project;
      const files = { [CART]: json(CART_SOURCE) };
      await inWorkspace(project, { files, synced: [CART_FILE] }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART]);
        await seedTranslations(project, FRENCH, withStatus(CART_FRENCH, "approved"));
        const before = await readMain(projectId);

        await workspace.write(CART, json({ ...CART_SOURCE, pay: "Pay the order" }));
        await workspace.write("cart/fr-FR.json", json({ title: "Mon panier" }));
        const onDisk = await workspace.readAll();
        // No API key: a dry run makes no requests.
        const dryPush = await runHlReport(workspace, "", [...PUSH_TRANSLATIONS, "--dry-run"]);
        expect(dryPush).toEqual({
          action: "push",
          complete: true,
          plannedFiles: 1,
          uploadedFiles: 1,
          failedItems: 0,
          dryRun: true,
          translations: [
            { sourcePath: CART, locale: FRENCH, path: "cart/fr-FR.json", status: "planned" },
          ],
        });
        // With a key that could write, too.
        await runHlReport(workspace, secret, [...PUSH_TRANSLATIONS, "--dry-run"]);
        expect(await runHlReport(workspace, secret, [...PULL, "--dry-run"])).toMatchObject({
          complete: true,
          plannedFiles: 1,
          downloaded: 1,
          dryRun: true,
        });
        expect(await workspace.readAll()).toEqual(onDisk);
        expect(await readMain(projectId)).toEqual(before);
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.pull.missing
  it(
    "fails a pull of a file or language the project does not have, unless they may be missing",
    async () => {
      const { project, secret } = await provisionProject([FRENCH]);
      // Only one of the two files was ever pushed.
      const cart = { [CART]: json(CART_SOURCE) };
      await inWorkspace(project, { files: cart, synced: [CART_FILE] }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART]);
      });
      await seedTranslations(project, FRENCH, withStatus(CART_FRENCH, "approved"));

      const options = {
        files: { ...cart, [FOOTER]: json(FOOTER_SOURCE) },
        synced: [CART_FILE, FOOTER_FILE],
        targetLocales: [FRENCH, GERMAN],
      };
      await inWorkspace(project, options, async (workspace) => {
        const counts = { plannedFiles: 2, downloaded: 1, skipped: 3, missing: 3, failed: 0 };
        const missing = [
          `${CART} (${GERMAN}: not a project language)`,
          `${FOOTER} (${FRENCH})`,
          `${FOOTER} (${GERMAN}: not a project language)`,
        ];
        const failed = await runRefused(
          workspace,
          secret,
          PULL,
          `found no translation for 3 file(s): ${missing.join("; ")} (pass --allow-missing to skip them)`,
        );
        expect(failed).toMatchObject(counts);
        // What the project does have is written either way.
        const pulled = {
          [CART]: json(CART_SOURCE),
          "cart/fr-FR.json": json(CART_FRENCH),
          [FOOTER]: json(FOOTER_SOURCE),
        };
        expect(await workspace.readAll()).toEqual(pulled);

        const allowed = await runHlReport(workspace, secret, [...PULL, "--allow-missing"]);
        expect(allowed).toMatchObject({ complete: true, ...counts });
        expect(await workspace.readAll()).toEqual(pulled);
        const uploaded = await readSourceFiles(project.projectId);
        expect(uploaded.map(({ sourcePath }) => sourcePath)).toEqual([CART]);
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.pull.missing
  it(
    "leaves out untranslated strings and files as the app's own download does",
    async () => {
      const { page, project, secret } = await provisionProject();
      const labels = "labels/en-US.properties";
      const files = {
        [CART]: json(CART_SOURCE),
        [FOOTER]: json(FOOTER_SOURCE),
        [labels]: "save=Save\ncancel=Cancel\n",
      };
      const synced = [CART_FILE, FOOTER_FILE];
      const { title } = CART_FRENCH;
      await inWorkspace(project, { files, synced }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART, FOOTER]);
        await seedTranslations(project, FRENCH, { title: { text: title, status: "approved" } });

        const skipFiles = await runHlReport(workspace, secret, [
          ...PULL,
          "--skip-untranslated-files",
        ]);
        const untranslated = [`${FOOTER} (${FRENCH})`];
        const counts = { complete: true, downloaded: 1, skipped: 1, missing: 0, untranslated };
        expect(skipFiles).toMatchObject(counts);
        expect(await workspace.readAll()).toEqual({
          ...files,
          "cart/fr-FR.json": json({ ...CART_SOURCE, title }),
        });

        const skipBoth = await runHlReport(workspace, secret, [
          ...PULL,
          "--skip-untranslated-files",
          "--skip-untranslated-strings",
        ]);
        expect(skipBoth).toMatchObject(counts);
        const pulled = { ...files, "cart/fr-FR.json": json({ title }) };
        expect(await workspace.readAll()).toEqual(pulled);

        const { files: zipped } = await downloadZip(page, project, {
          sourcePaths: [CART, FOOTER],
          locale: FRENCH,
          skipUntranslatedFiles: true,
          skipUntranslatedStrings: true,
          leavesOut: true,
        });
        expect(Object.keys(zipped)).toEqual([`${FRENCH}/${CART}`]);
        const pulledCart = await workspace.read("cart/fr-FR.json");
        expect(zipped[`${FRENCH}/${CART}`]!.equals(pulledCart)).toBe(true);
      });

      // A format that cannot leave strings out fails, and the other files are still written.
      const withLabels = [CART_FILE, { from: labels, to: "labels/{{target}}.properties" }];
      await inWorkspace(project, { files, synced: withLabels }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART, labels]);
        const report = await runRefused(
          workspace,
          secret,
          [...PULL, "--skip-untranslated-strings"],
          "--skip-untranslated-strings is not supported for this file format",
        );
        expect(report).toMatchObject({ downloaded: 1, failed: 1 });
        expect(await workspace.readAll()).toEqual({
          ...files,
          "cart/fr-FR.json": json({ title }),
        });
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.pull.build
  it(
    "builds two languages into a zip with the paths of the repository",
    async () => {
      const { project, secret } = await provisionProject([FRENCH, GERMAN, JAPANESE]);
      const files = { [CART]: json(CART_SOURCE), [FOOTER]: json(FOOTER_SOURCE) };
      const synced = [CART_FILE, FOOTER_FILE];
      const targetLocales = [FRENCH, GERMAN];
      await inWorkspace(project, { files, synced, targetLocales }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART, FOOTER]);
        await seedTranslations(project, FRENCH, withStatus(CART_FRENCH, "approved"));
        await seedTranslations(project, GERMAN, {
          ...withStatus(CART_GERMAN, "approved"),
          pay: { text: CART_GERMAN.pay, status: "needs_review" },
        });

        const zipPath = `dist/${randomUUID().slice(0, 8)}.zip`;
        const locales = targetLocales.flatMap((locale) => ["--locale", locale]);
        const options = ["--approved-only", "--zip", zipPath];
        const template = ["--path-template", "{{sourceDir}}/{{target}}{{sourceExt}}"];
        // A language the project does not have starts no build and writes no zip.
        await runRefused(
          workspace,
          secret,
          [...BUILD, "--locale", "es-ES", ...options],
          "locale_not_in_project (HTTP 400)",
        );
        expect(await workspace.readAll()).toEqual(files);

        const report = await runHlReport(workspace, secret, [
          ...BUILD,
          ...locales,
          ...options,
          ...template,
        ]);
        const build = await readBuild(project.projectId);
        expect(report).toEqual({
          action: "build",
          complete: true,
          buildId: build.id,
          status: "finished",
          fileCount: 4,
          zip: zipPath,
        });
        expect(build).toMatchObject({
          status: "finished",
          branchName: MAIN,
          fileCount: 4,
          skipped: [],
          failures: [],
        });

        const zip = await JSZip.loadAsync(await workspace.read(zipPath), { checkCRC32: true });
        const zipped: Record<string, string> = {};
        for (const entry of Object.values(zip.files).filter(({ dir }) => !dir)) {
          zipped[entry.name] = await entry.async("string");
        }
        const translated = {
          "cart/fr-FR.json": json(CART_FRENCH),
          // Nobody approved this one, so the file has its source text.
          "cart/de-DE.json": json({ ...CART_GERMAN, pay: CART_SOURCE.pay }),
          "footer/fr-FR.json": json(FOOTER_SOURCE),
          "footer/de-DE.json": json(FOOTER_SOURCE),
        };
        expect(zipped).toEqual(translated);

        // Unpacked over the repository, the zip gives what a pull writes.
        await runHlReport(workspace, secret, [...PULL, "--approved-only"]);
        const { [zipPath]: _zip, ...onDisk } = await workspace.readAll();
        expect(onDisk).toEqual({ ...files, ...translated });
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.pseudo
  it(
    "makes the same pseudo-translation in the repository and on the platform",
    async () => {
      const { project, secret } = await provisionProject();
      const files = { [CART]: json(CART_SOURCE), [FOOTER]: json(FOOTER_SOURCE) };
      await inWorkspace(project, { files, synced: [CART_FILE, FOOTER_FILE] }, async (workspace) => {
        await pushAndWait(workspace, secret, project, [CART, FOOTER]);

        const zipPath = "pseudo.zip";
        const report = await runHlReport(workspace, secret, [
          ...BUILD,
          ...["--pseudo", "--locale", "en-XB", "--zip", zipPath],
          ...["--path-template", "{{sourceDir}}/{{target}}{{sourceExt}}"],
        ]);
        expect(report).toMatchObject({ complete: true, fileCount: 2 });
        const zip = await JSZip.loadAsync(await workspace.read(zipPath), { checkCRC32: true });

        const local = await runHlReport(workspace, secret, [
          "pseudo",
          ...["--locale", "en-XB"],
          ...JSON_REPORT,
        ]);
        expect(local).toMatchObject({ locale: "en-XB", strings: 5 });
        const cart = (await workspace.read("cart/en-XB.json")).toString("utf8");
        expect(JSON.parse(cart).pay).toBe("[!! Ṕâẏẏẏ ńŏŏŏẘ !!]");
        for (const path of ["cart/en-XB.json", "footer/en-XB.json"]) {
          const written = await workspace.read(path);
          expect(await zip.file(path)!.async("string")).toBe(written.toString("utf8"));
        }

        // The new files are not source files, and no translation was saved.
        const push = await runHlReport(workspace, secret, PUSH);
        expect(push).toMatchObject({ complete: true });
        const uploaded = await readSourceFiles(project.projectId);
        expect([...new Set(uploaded.map(({ sourcePath }) => sourcePath))]).toEqual([CART, FOOTER]);
        expect(await readTranslations(project.projectId, FRENCH)).toEqual({});
      });
    },
    TEST_TIMEOUT_MS,
  );
});
