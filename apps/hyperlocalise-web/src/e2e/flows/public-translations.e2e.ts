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

import { asc, count, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  readApprovals,
  readTranslations,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  downloadBuild,
  expectRefused,
  jsonRequest,
  publicApiJson,
  publicApiRequest,
  runBuild,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";

const TEST_TIMEOUT_MS = 300_000;
const SOURCE = { greeting: "Hello", farewell: "Goodbye", thanks: "Thank you" };
const FRENCH = { greeting: "Bonjour", farewell: "Au revoir", thanks: "Merci" };
const GERMAN = { greeting: "Hallo", farewell: "Tschüss", thanks: "Danke" };

type ImportRecord = {
  id: string;
  sourcePath: string;
  locale: string;
  importStatus: string;
  state: { status: string };
};

function importForm(
  sourcePath: string,
  locale: string,
  translations: Record<string, string>,
  options: Record<string, string> = {},
): RequestInit {
  const form = new FormData();
  form.set("sourcePath", sourcePath);
  form.set("locale", locale);
  for (const [name, value] of Object.entries(options)) {
    form.set(name, value);
  }
  form.set(
    "file",
    new Blob([JSON.stringify(translations)], { type: "application/json" }),
    `${locale}.json`,
  );
  return { method: "POST", body: form };
}

function bilingualForm(locale: string, csv: string): RequestInit {
  const form = new FormData();
  form.set("locale", locale);
  form.set("file", new Blob([csv], { type: "text/csv" }), "bilingual.csv");
  return { method: "POST", body: form };
}

/** Imports a translated file and waits until the import has ended. */
async function runImport(secret: string, projectPath: string, form: RequestInit) {
  const { import: queued } = await publicApiJson<{ import: { id: string; status: string } }>(
    secret,
    `${projectPath}/translations/imports`,
    202,
    form,
  );
  expect(queued.status).toBe("queued");
  return vi.waitFor(async () => {
    const { import: record } = await publicApiJson<{ import: ImportRecord }>(
      secret,
      `${projectPath}/translations/imports/${queued.id}`,
    );
    expect(["imported", "failed"]).toContain(record.state.status);
    return record;
  }, BACKGROUND_WORK);
}

function readStrings(projectId: string) {
  return db
    .select({
      key: schema.projectTranslationKeys.key,
      sourceText: schema.projectTranslationKeys.sourceText,
      maxLength: schema.projectTranslationKeys.maxLength,
      tags: schema.projectTranslationKeys.tags,
      designUrl: schema.projectTranslationKeys.designUrl,
    })
    .from(schema.projectTranslationKeys)
    .where(eq(schema.projectTranslationKeys.projectId, projectId))
    .orderBy(asc(schema.projectTranslationKeys.key));
}

/** Everything the routes in this file could change, to check that a refused call changed nothing. */
async function readProjectState(projectId: string) {
  const [builds] = await db
    .select({ total: count() })
    .from(schema.projectTranslationBuilds)
    .where(eq(schema.projectTranslationBuilds.projectId, projectId));
  // An import stores the file it was sent before it runs.
  const [files] = await db
    .select({ total: count() })
    .from(schema.storedFiles)
    .where(eq(schema.storedFiles.projectId, projectId));
  return {
    strings: await readStrings(projectId),
    french: await readApprovals(projectId),
    german: await readTranslations(projectId, "de-DE"),
    builds: builds!.total,
    files: files!.total,
  };
}

/** Signs in as a new admin with a French and German project and a key with every scope. */
async function provisionProject() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const identity = await loginAsAdmin(page);
  const project = await provisionNativeProjectFixture(identity, "Public translations E2E", {
    targetLocales: ["fr-FR", "de-DE"],
  });
  const { secret } = await createApiKey(page, identity);
  return { page, identity, project, secret, projectPath: `/v1/projects/${project.projectId}` };
}

/** `provisionProject`, with one uploaded file that holds `SOURCE`. */
async function provisionProjectWithFile() {
  const fixture = await provisionProject();
  const sourcePath = `locales/translations-${randomUUID().slice(0, 8)}.json`;
  await uploadSourceFile(
    fixture.secret,
    fixture.project.projectId,
    sourcePath,
    `${JSON.stringify(SOURCE, null, 2)}\n`,
  );
  await waitForStrings(fixture.secret, fixture.project.projectId, sourcePath, 3);
  return { ...fixture, sourcePath };
}

const withStatus = <S extends "approved" | "needs_review">(
  texts: Record<string, string>,
  status: S,
) => Object.fromEntries(Object.entries(texts).map(([key, text]) => [key, { text, status }]));

describe("public translations API", () => {
  useE2eBrowser();

  // @journey dev.translation
  it(
    "imports a file, approves it, sends one string back, and keeps approved text on the next import",
    async () => {
      const { page, identity, project, secret, projectPath, sourcePath } =
        await provisionProjectWithFile();

      const first = await runImport(secret, projectPath, importForm(sourcePath, "fr-FR", FRENCH));
      expect(first).toMatchObject({
        sourcePath,
        locale: "fr-FR",
        importStatus: "needs_review",
        state: { status: "imported", imported: 3, unmatched: 0 },
      });
      expect(await readTranslations(project.projectId)).toEqual(withStatus(FRENCH, "needs_review"));

      const approved = await publicApiJson<{ updated: number }>(
        secret,
        `${projectPath}/translations/approve`,
        200,
        jsonRequest("POST", { keys: Object.keys(SOURCE), locales: ["fr-FR"] }),
      );
      expect(approved).toEqual({ updated: 3 });
      const approvals = await readApprovals(project.projectId);
      for (const [key, text] of Object.entries(FRENCH)) {
        expect(approvals[key]).toMatchObject({
          text,
          status: "approved",
          reviewedByUserId: project.userId,
        });
      }

      const sentBack = await publicApiJson<{ updated: number }>(
        secret,
        `${projectPath}/translations/send-to-review`,
        200,
        jsonRequest("POST", { keys: ["thanks"], locales: ["fr-FR"] }),
      );
      expect(sentBack).toEqual({ updated: 1 });
      const afterReview = await readApprovals(project.projectId);
      expect(afterReview.thanks).toMatchObject({
        text: FRENCH.thanks,
        status: "needs_review",
        reviewedByUserId: null,
      });
      expect(afterReview.greeting).toMatchObject({ status: "approved" });
      expect(afterReview.farewell).toMatchObject({ status: "approved" });

      // Approved text stays as it was, even when the import approves what it writes.
      const changed = { greeting: "Salut", farewell: "Adieu", thanks: "Merci bien" };
      const kept = await runImport(
        secret,
        projectPath,
        importForm(sourcePath, "fr-FR", changed, { status: "approve_changed" }),
      );
      expect(kept.state).toMatchObject({ status: "imported", imported: 1, keptApproved: 2 });
      const protectedTexts = withStatus({ ...FRENCH, thanks: changed.thanks }, "approved");
      expect(await readTranslations(project.projectId)).toEqual(protectedTexts);

      // A developer may import, but not approve, so their key cannot replace approved text.
      const { identity: developer } = await signInMember(page, identity, "developer");
      const { secret: developerSecret } = await createApiKey(page, developer);
      await expectRefused(
        developerSecret,
        `${projectPath}/translations/imports`,
        importForm(sourcePath, "fr-FR", changed, { overwriteApproved: "true" }),
        403,
        "overwrite_approved_forbidden",
      );
      expect(await readTranslations(project.projectId)).toEqual(protectedTexts);

      // A translator may not import files at all, in either format.
      const { identity: translator } = await signInMember(page, identity, "translator");
      const { secret: translatorSecret } = await createApiKey(page, translator);
      const csv = [
        "key,source_locale,target_locale,source_text,target_text,source_path",
        `thanks,en-US,fr-FR,${SOURCE.thanks},Merci bien,${sourcePath}`,
      ].join("\n");
      for (const [path, form] of [
        ["/translations/imports", importForm(sourcePath, "fr-FR", changed)],
        ["/bilingual-file", bilingualForm("fr-FR", csv)],
      ] as const) {
        await expectRefused(translatorSecret, `${projectPath}${path}`, form, 403, "forbidden");
      }
      expect(await readTranslations(project.projectId)).toEqual(protectedTexts);

      // Asked to, an approver's import replaces it.
      const replaced = await runImport(
        secret,
        projectPath,
        importForm(sourcePath, "fr-FR", changed, {
          status: "approve_changed",
          overwriteApproved: "true",
        }),
      );
      expect(replaced.state).toMatchObject({ status: "imported", imported: 2, unchanged: 1 });
      expect(await readTranslations(project.projectId)).toEqual(withStatus(changed, "approved"));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.translation.build
  it(
    "builds two languages into one zip, and says which files had no translation",
    async () => {
      const { project, secret, projectPath, sourcePath } = await provisionProjectWithFile();

      // Nothing is translated yet: the build ends, with every file listed as skipped.
      const empty = await runBuild(secret, projectPath, { skipUntranslatedFiles: true });
      expect(empty).toMatchObject({ status: "finished", fileCount: 0, failures: [], error: null });
      expect(empty.skipped).toHaveLength(2);
      expect(empty.skipped).toEqual(
        expect.arrayContaining(
          ["fr-FR", "de-DE"].map((locale) => ({ sourcePath, locale, reason: "file_untranslated" })),
        ),
      );
      expect(await downloadBuild(secret, projectPath, empty.id)).toEqual({});

      await seedTranslations(project, "fr-FR", withStatus(FRENCH, "approved"));
      // One German string is not approved, so an approved-only build writes its source text.
      await seedTranslations(project, "de-DE", {
        ...withStatus(GERMAN, "approved"),
        thanks: { text: GERMAN.thanks, status: "needs_review" },
      });
      const build = await runBuild(secret, projectPath, {
        locales: ["fr-FR", "de-DE"],
        approvedOnly: true,
      });
      expect(build).toMatchObject({
        status: "finished",
        locales: ["fr-FR", "de-DE"],
        fileCount: 2,
        skipped: [],
        failures: [],
      });
      expect(await downloadBuild(secret, projectPath, build.id)).toEqual({
        [`fr-FR/${sourcePath}`]: FRENCH,
        [`de-DE/${sourcePath}`]: { ...GERMAN, thanks: SOURCE.thanks },
      });

      const [row] = await db
        .select()
        .from(schema.projectTranslationBuilds)
        .where(eq(schema.projectTranslationBuilds.id, build.id));
      expect(row).toMatchObject({
        projectId: project.projectId,
        status: "finished",
        approvedOnly: true,
        fileCount: 2,
      });
      expect(row!.storedFileId).toBeTruthy();
      expect(row!.finishedAt).toBeInstanceOf(Date);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.translation.strings
  it(
    "creates strings in a batch, changes their labels and limits, and saves nothing of a bad batch",
    async () => {
      const { project, secret, projectPath } = await provisionProject();
      const batchPath = `${projectPath}/strings/batch`;

      const created = await publicApiJson<{ created: number; updated: number }>(
        secret,
        batchPath,
        200,
        jsonRequest("POST", {
          strings: [
            { key: "cart.pay", sourceText: "Pay now", maxLength: 20 },
            { key: "cart.title", sourceText: "Your cart" },
          ],
        }),
      );
      expect(created).toMatchObject({ created: 2, updated: 0 });

      // The bulk update sets labels and the design link. Length limits change through the batch.
      const designUrl = "https://www.figma.com/file/example/frame";
      const tagged = await publicApiJson<{ updated: number }>(
        secret,
        `${projectPath}/strings/bulk-update`,
        200,
        jsonRequest("POST", {
          keys: ["cart.pay", "cart.title"],
          addTags: ["release-7"],
          designUrl,
        }),
      );
      expect(tagged).toEqual({ updated: 2 });
      const limited = await publicApiJson<{ created: number; updated: number }>(
        secret,
        batchPath,
        200,
        jsonRequest("POST", {
          strings: [
            { key: "cart.pay", maxLength: 12 },
            { key: "cart.title", maxLength: 30 },
          ],
        }),
      );
      expect(limited).toMatchObject({ created: 0, updated: 2 });
      const saved = [
        {
          key: "cart.pay",
          sourceText: "Pay now",
          maxLength: 12,
          tags: ["release-7"],
          designUrl,
        },
        {
          key: "cart.title",
          sourceText: "Your cart",
          maxLength: 30,
          tags: ["release-7"],
          designUrl,
        },
      ];
      expect(await readStrings(project.projectId)).toEqual(saved);

      // One transaction: the new string without a source text undoes the two before it.
      const refused = await expectRefused(
        secret,
        batchPath,
        jsonRequest("POST", {
          strings: [
            { key: "cart.pay", sourceText: "Pay later" },
            { key: "cart.empty", sourceText: "Your cart is empty" },
            { key: "cart.broken" },
          ],
        }),
        400,
        "invalid_body",
      );
      expect(refused.headers.get("x-failed-item")).toBe("2");
      expect(await readStrings(project.projectId)).toEqual(saved);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.metadata
  it(
    "keeps a developer's own data on strings, and counts which keys are in use",
    async () => {
      const { page, identity, project, secret, projectPath } = await provisionProject();
      const stringsPath = `${projectPath}/strings`;
      type ApiString = { id: string; sourceText: string; customMetadata: Record<string, string> };
      const create = async (key: string, customMetadata?: Record<string, string>) => {
        const { string } = await publicApiJson<{ string: ApiString }>(
          secret,
          stringsPath,
          201,
          jsonRequest("POST", { key, sourceText: "Pay now", customMetadata }),
        );
        return string;
      };
      const change = async (id: string, body: Record<string, unknown>) => {
        const { string } = await publicApiJson<{ string: ApiString }>(
          secret,
          `${stringsPath}/${id}`,
          200,
          jsonRequest("PATCH", body),
        );
        return string;
      };
      const read = async (id: string) => {
        const { string } = await publicApiJson<{ string: ApiString }>(
          secret,
          `${stringsPath}/${id}`,
        );
        return string.customMetadata;
      };
      const readKeysInUse = async (apiKey: string, query = "") => {
        const { keys } = await publicApiJson<{ keys: Array<{ key: string; stringCount: number }> }>(
          apiKey,
          `/v1/string-metadata-keys${query}`,
        );
        return Object.fromEntries(keys.map(({ key, stringCount }) => [key, stringCount]));
      };

      const pay = await create("cart.pay", { ticket: "WX-1", legacyId: "42" });
      expect(pay.customMetadata).toEqual({ ticket: "WX-1", legacyId: "42" });
      const title = await create("cart.title", { ticket: "WX-2" });
      const plain = await create("cart.help");
      expect(plain.customMetadata).toEqual({});

      // A change sets one key, removes another, and leaves the rest and the string alone.
      const changed = await change(pay.id, {
        customMetadata: { legacyId: null, "release.team": "Checkout" },
      });
      expect(changed).toMatchObject({ sourceText: "Pay now" });
      const saved = { ticket: "WX-1", "release.team": "Checkout" };
      expect(changed.customMetadata).toEqual(saved);
      // Neither a new source text nor a note for translators takes the data away.
      await change(pay.id, { sourceText: "Pay today", context: "The button in the cart" });
      expect(await read(pay.id)).toEqual(saved);
      expect(await readKeysInUse(secret)).toEqual({ ticket: 2, "release.team": 1 });

      // The limits count characters, in every writing system.
      const longest = "決".repeat(2_000);
      await change(title.id, { customMetadata: { note: longest } });
      expect(await read(title.id)).toEqual({ ticket: "WX-2", note: longest });

      const entries = (total: number) =>
        Object.fromEntries(Array.from({ length: total }, (_, index) => [`key${index}`, "x"]));
      const refusedChanges = [
        [{ note: "決".repeat(2_001) }, "invalid_body"],
        [{ "not a key": "x" }, "invalid_body"],
        [{ ticket: 7 }, "invalid_body"],
        // One more than a string holds, with the two it has.
        [entries(49), "invalid_custom_metadata"],
      ] as const;
      for (const [customMetadata, error] of refusedChanges) {
        await expectRefused(
          secret,
          `${stringsPath}/${pay.id}`,
          jsonRequest("PATCH", { sourceText: "Pay later", customMetadata }),
          400,
          error,
        );
      }
      await expectRefused(
        secret,
        stringsPath,
        jsonRequest("POST", {
          key: "cart.full",
          sourceText: "Your cart is full",
          customMetadata: entries(51),
        }),
        400,
        "invalid_body",
      );
      expect(await read(pay.id)).toEqual(saved);
      expect(
        (await readStrings(project.projectId)).map(({ key, sourceText }) => [key, sourceText]),
      ).toEqual([
        ["cart.help", "Pay now"],
        ["cart.pay", "Pay today"],
        ["cart.title", "Pay now"],
      ]);

      // Each project counts its own strings.
      const second = await provisionNativeProjectFixture(identity, "Second metadata E2E");
      await publicApiJson(
        secret,
        `/v1/projects/${second.projectId}/strings`,
        201,
        jsonRequest("POST", {
          key: "home",
          sourceText: "Home",
          customMetadata: { ticket: "WX-3", owner: "Web" },
        }),
      );
      expect(await readKeysInUse(secret)).toEqual({
        ticket: 3,
        "release.team": 1,
        note: 1,
        owner: 1,
      });
      expect(await readKeysInUse(secret, `?projectId=${second.projectId}`)).toEqual({
        ticket: 1,
        owner: 1,
      });

      // Another workspace learns nothing of it.
      await page.context().clearCookies();
      const other = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, other);
      const { secret: otherSecret } = await createApiKey(page, other);
      expect(await readKeysInUse(otherSecret)).toEqual({});
      await expectRefused(
        otherSecret,
        `/v1/string-metadata-keys?projectId=${project.projectId}`,
        undefined,
        404,
        "project_not_found",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.translation
  it(
    "exports a bilingual file and imports it back with a correction",
    async () => {
      const { project, secret, projectPath, sourcePath } = await provisionProjectWithFile();
      await seedTranslations(project, "fr-FR", withStatus(FRENCH, "needs_review"));

      const query = new URLSearchParams({ locale: "fr-FR", format: "csv", filePath: sourcePath });
      const download = await publicApiRequest(secret, `${projectPath}/bilingual-file?${query}`);
      expect(download.status).toBe(200);
      const csv = await download.text();
      for (const key of ["greeting", "farewell", "thanks"] as const) {
        expect(csv).toContain(`${key},en-US,fr-FR,${SOURCE[key]},${FRENCH[key]},${sourcePath}`);
      }

      const result = await publicApiJson<{ import: Record<string, number> }>(
        secret,
        `${projectPath}/bilingual-file`,
        200,
        bilingualForm("fr-FR", csv.replace(FRENCH.greeting, "Salut")),
      );
      expect(result.import).toMatchObject({ matched: 3, imported: 1, unchanged: 2, skipped: 0 });
      // The corrected row is approved. The rows nobody changed still wait for review.
      expect(await readTranslations(project.projectId)).toEqual({
        ...withStatus(FRENCH, "needs_review"),
        greeting: { text: "Salut", status: "approved" },
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.key.scope
  it(
    "refuses a key without the needed scope on each route, and changes nothing",
    async () => {
      const { page, identity, project, secret, projectPath, sourcePath } =
        await provisionProjectWithFile();
      await seedTranslations(project, "fr-FR", {
        ...withStatus(FRENCH, "needs_review"),
        greeting: { text: FRENCH.greeting, status: "approved" },
      });
      const build = await runBuild(secret, projectPath, { locales: ["fr-FR"] });
      const imported = await runImport(
        secret,
        projectPath,
        importForm(sourcePath, "de-DE", GERMAN),
      );
      const { secret: jobsOnly } = await createApiKey(page, identity, ["jobs:read"]);
      const { secret: filesReader } = await createApiKey(page, identity, ["files:read"]);
      const before = await readProjectState(project.projectId);

      const csv = [
        "key,source_locale,target_locale,source_text,target_text,source_path",
        `thanks,en-US,fr-FR,${SOURCE.thanks},Merci bien,${sourcePath}`,
      ].join("\n");
      const selection = { keys: Object.keys(SOURCE), locales: ["fr-FR"] };
      // Made for each call: a form can be sent only once.
      const writes = (): Array<[string, RequestInit | undefined]> => [
        ["/translations/imports", importForm(sourcePath, "fr-FR", { thanks: "Merci bien" })],
        [`/translations/imports/${imported.id}`, undefined],
        ["/translations/approve", jsonRequest("POST", selection)],
        ["/translations/send-to-review", jsonRequest("POST", selection)],
        ["/strings/batch", jsonRequest("POST", { strings: [{ key: "new", sourceText: "New" }] })],
        ["/strings/bulk-update", jsonRequest("POST", { keys: ["greeting"], addTags: ["refused"] })],
        ["/bilingual-file", bilingualForm("fr-FR", csv)],
      ];
      const reads: Array<[string, RequestInit | undefined]> = [
        ["/translations/builds", jsonRequest("POST", { locales: ["fr-FR"] })],
        [`/translations/builds/${build.id}`, undefined],
        [`/translations/builds/${build.id}/download`, undefined],
        ["/bilingual-file?locale=fr-FR&format=csv", undefined],
      ];
      for (const [path, init] of [...writes(), ...reads]) {
        await expectRefused(jobsOnly, `${projectPath}${path}`, init, 403, "forbidden");
      }
      for (const [path, init] of writes()) {
        await expectRefused(filesReader, `${projectPath}${path}`, init, 403, "forbidden");
      }

      expect(await readProjectState(project.projectId)).toEqual(before);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.translation.language
  it(
    "keeps a key limited to French out of German",
    async () => {
      const { page, identity, project, secret, projectPath, sourcePath } =
        await provisionProjectWithFile();
      await seedTranslations(project, "fr-FR", withStatus(FRENCH, "needs_review"));
      await seedTranslations(project, "de-DE", withStatus(GERMAN, "needs_review"));
      const germanBuild = await runBuild(secret, projectPath, { locales: ["de-DE"] });

      // A reviewer may approve, but the project gives their team French only.
      const { identity: reviewer } = await signInMember(page, identity, "reviewer");
      const { secret: frenchSecret } = await createApiKey(page, reviewer);
      await db
        .update(schema.projects)
        .set({ owningTeamLocales: ["fr-FR"] })
        .where(eq(schema.projects.id, project.projectId));
      const before = await readProjectState(project.projectId);

      const keys = Object.keys(SOURCE);
      const csv = [
        "key,source_locale,target_locale,source_text,target_text,source_path",
        `thanks,en-US,de-DE,${SOURCE.thanks},Vielen Dank,${sourcePath}`,
      ].join("\n");
      const german: Array<[string, RequestInit | undefined]> = [
        ["/translations/imports", importForm(sourcePath, "de-DE", { thanks: "Vielen Dank" })],
        ["/translations/approve", jsonRequest("POST", { keys, locales: ["de-DE"] })],
        ["/translations/send-to-review", jsonRequest("POST", { keys, locales: ["de-DE"] })],
        ["/translations/builds", jsonRequest("POST", { locales: ["de-DE"] })],
        [`/translations/builds/${germanBuild.id}/download`, undefined],
        ["/bilingual-file?locale=de-DE&format=csv", undefined],
        ["/bilingual-file", bilingualForm("de-DE", csv)],
        // Naming no language means every language, German too.
        ["/translations/approve", jsonRequest("POST", { keys })],
        ["/translations/builds", jsonRequest("POST", {})],
      ];
      for (const [path, init] of german) {
        await expectRefused(frenchSecret, `${projectPath}${path}`, init, 403, "locale_forbidden");
      }
      expect(await readProjectState(project.projectId)).toEqual(before);

      // French works with the same key.
      const imported = await runImport(
        frenchSecret,
        projectPath,
        importForm(sourcePath, "fr-FR", { ...FRENCH, thanks: "Merci bien" }),
      );
      expect(imported.state).toMatchObject({ status: "imported", imported: 1, unchanged: 2 });
      expect(
        await publicApiJson(
          frenchSecret,
          `${projectPath}/translations/approve`,
          200,
          jsonRequest("POST", { keys, locales: ["fr-FR"] }),
        ),
      ).toEqual({ updated: 3 });
      const build = await runBuild(frenchSecret, projectPath, { locales: ["fr-FR"] });
      expect(await downloadBuild(frenchSecret, projectPath, build.id)).toEqual({
        [`fr-FR/${sourcePath}`]: { ...FRENCH, thanks: "Merci bien" },
      });
      expect(await readTranslations(project.projectId, "de-DE")).toEqual(before.german);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.key.workspace
  it(
    "answers 404 for a build or import of another workspace",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const other = await provisionWorkspaceIdentity();
      await loginAsIdentity(page, other);
      const otherProject = await provisionNativeProjectFixture(other, "Other workspace E2E");
      const { secret: otherSecret } = await createApiKey(page, other);

      const { secret, projectPath, sourcePath } = await provisionProjectWithFile();
      const imported = await runImport(
        secret,
        projectPath,
        importForm(sourcePath, "fr-FR", FRENCH),
      );
      const build = await runBuild(secret, projectPath, { locales: ["fr-FR"] });

      const buildPath = `/translations/builds/${build.id}`;
      const importPath = `/translations/imports/${imported.id}`;
      for (const path of [buildPath, `${buildPath}/download`, importPath]) {
        await expectRefused(
          otherSecret,
          `${projectPath}${path}`,
          undefined,
          404,
          "project_not_found",
        );
      }
      // Under the other workspace's own project, the ids name nothing.
      const ownPath = `/v1/projects/${otherProject.projectId}`;
      for (const path of [buildPath, `${buildPath}/download`]) {
        await expectRefused(otherSecret, `${ownPath}${path}`, undefined, 404, "build_not_found");
      }
      await expectRefused(
        otherSecret,
        `${ownPath}${importPath}`,
        undefined,
        404,
        "translation_import_not_found",
      );
    },
    TEST_TIMEOUT_MS,
  );
});
