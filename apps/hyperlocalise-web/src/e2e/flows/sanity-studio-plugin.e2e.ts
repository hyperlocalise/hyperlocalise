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
 * The Sanity Studio plugin against our API. The requests and the documents it writes come from the
 * plugin's own code. Only its React views and the Sanity dataset are played by
 * `helpers/sanity-studio.ts`. The Sanity connection that imports documents is in `sanity.e2e.ts`.
 */
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { readTranslations, signInMember } from "../helpers/content-editor-fixture";
import { signInToNewWorkspace } from "../helpers/file-job-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { createApiKey, createOtherWorkspaceKey, revokeApiKey } from "../helpers/public-api";
import {
  paragraph,
  paragraphs,
  sanityStudio,
  studioDataset,
  type StudioDocument,
} from "../helpers/sanity-studio";

const TEST_TIMEOUT_MS = 480_000;
/** The answer to a key that is wrong or revoked. */
const REFUSED = "sanity_api_key_invalid";
/** What the AI mock writes for a text. */
const machine = (source: string, locale = "fr-FR") => `[${locale}] ${source}`;

const POST = {
  _id: "post-tides",
  _type: "post",
  _rev: "r1",
  language: "en-US",
  title: "Reading the tides",
  slug: { _type: "slug", current: "reading-the-tides" },
  body: [
    paragraph("a", "Start at the old harbour."),
    paragraph("b", "Follow the coast path."),
    paragraph("c", "Bring a flask of tea."),
  ],
} satisfies StudioDocument;

const entry = (language: string, value: string) => ({
  _type: "internationalizedArrayStringValue",
  _key: language,
  language,
  value,
});
const PRODUCT = {
  _id: "product-flask",
  _type: "product",
  title: [entry("en-US", "Steel flask")],
  tagline: [entry("en-US", "Hot for twelve hours")],
} satisfies StudioDocument;

const FRENCH_PRODUCT = { ...PRODUCT, title: [...PRODUCT.title, entry("fr-FR", "Gourde")] };

async function newStudio(targetLocales?: string[], ...documents: StudioDocument[]) {
  const workspace = await signInToNewWorkspace();
  const project = await provisionNativeProjectFixture(workspace.identity, "Sanity Studio E2E", {
    targetLocales,
  });
  const dataset = studioDataset(...documents);
  return {
    ...project,
    ...dataset,
    studio: sanityStudio(workspace.secret, project.projectId, dataset),
  };
}

/** The French version of a post, and whether anything of it is published. */
function frenchPost(documents: Map<string, StudioDocument>) {
  const french = [...documents.values()].filter(({ language }) => language === "fr-FR");
  expect(french).toHaveLength(1);
  expect(french[0]!._id).toMatch(/^drafts\./);
  return french[0]!;
}

async function sourcePaths(projectId: string) {
  const files = await db
    .select({ path: schema.repositorySourceFiles.sourcePath })
    .from(schema.repositorySourceFiles)
    .where(eq(schema.repositorySourceFiles.projectId, projectId));
  return files.map(({ path }) => path);
}

const codeOf = (request: Promise<unknown>) =>
  request.then(
    () => "allowed",
    (error: { code?: string }) => error.code ?? String(error),
  );

describe("Sanity Studio plugin", () => {
  useE2eBrowser();

  // @journey connect.plugin.sanity
  it(
    "translates a document and writes a linked draft in the new language",
    async () => {
      const { projectId, documents, studio } = await newStudio(undefined, POST);
      expect((await studio.connect()).projects).toMatchObject([
        { id: projectId, sourceLocale: "en-US", targetLocales: ["fr-FR"] },
      ]);

      const { jobId } = await studio.translate(POST);
      expect(await studio.waitForJob(jobId)).toMatchObject({ projectId, lastError: null });
      const [job] = await db.select().from(schema.jobs).where(eq(schema.jobs.id, jobId));
      expect(job).toMatchObject({ projectId, kind: "translation", status: "succeeded" });
      const saved = await readTranslations(projectId);
      expect(
        Object.values(saved)
          .map(({ text }) => text)
          .sort(),
      ).toEqual([POST.title, ...paragraphs(POST.body)].map((text) => machine(text)).sort());

      expect(await studio.write(POST)).toEqual({ updatedExisting: false, translatedKeyCount: 4 });
      const french = frenchPost(documents);
      expect(french).toMatchObject({ title: machine(POST.title), slug: POST.slug });
      expect(paragraphs(french.body)).toEqual(paragraphs(POST.body).map((text) => machine(text)));
      const links = [...documents.values()].find(({ _type }) => _type === "translation.metadata")!;
      expect(links.translations).toMatchObject([
        { language: "fr-FR", value: { _ref: french._id.replace("drafts.", "") } },
        { language: "en-US", value: { _ref: POST._id } },
      ]);
      expect(documents.get(POST._id)).toEqual(POST);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.sanity
  it(
    "never writes an old translation onto text that changed, and keeps one file under a new title",
    async () => {
      const { projectId, documents, studio } = await newStudio(undefined, POST);
      await studio.waitForJob((await studio.translate(POST)).jobId);
      await studio.write(POST);
      const { _id: frenchId } = frenchPost(documents);

      // A new first paragraph moves the others down, one is rewritten, and the title changes.
      const [harbour, , tea] = POST.body;
      const edited = {
        ...POST,
        title: "Reading the tides in winter",
        body: [
          paragraph("n", "Check the forecast first."),
          harbour!,
          paragraph("b", "Follow the cliff path."),
          tea!,
        ],
      };
      // Nothing in the new version sits where its text was sent, so there is nothing to write.
      await expect(studio.write(edited)).rejects.toThrow("No fr-FR translations are ready");

      await studio.waitForJob((await studio.translate(edited)).jobId);
      expect(await sourcePaths(projectId)).toHaveLength(1);
      expect(await studio.write(edited)).toEqual({ updatedExisting: true, translatedKeyCount: 5 });
      const french = frenchPost(documents);
      expect(french._id).toBe(frenchId);
      expect(french.title).toBe(machine(edited.title));
      expect(paragraphs(french.body)).toEqual(paragraphs(edited.body).map((text) => machine(text)));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.sanity
  it(
    "fills in the languages of a document's own fields, and takes the text they already have",
    async () => {
      const { projectId, documents, studio } = await newStudio(["fr-FR", "de-DE"], PRODUCT);
      expect(await codeOf(studio.translate(PRODUCT, "ja-JP"))).toBe(
        "job_target_locale_not_in_project",
      );
      expect(await codeOf(studio.write(PRODUCT))).toBe("sanity_document_not_collected");
      expect(await sourcePaths(projectId)).toEqual([]);

      await studio.waitForJob((await studio.translate(PRODUCT)).jobId);
      await expect(studio.write(PRODUCT, "de-DE")).rejects.toThrow(
        "No de-DE translations are ready",
      );
      await studio.write(PRODUCT);
      expect(documents.get(`drafts.${PRODUCT._id}`)).toMatchObject({
        title: [entry("en-US", "Steel flask"), entry("fr-FR", machine("Steel flask"))],
        tagline: [
          entry("en-US", "Hot for twelve hours"),
          entry("fr-FR", machine("Hot for twelve hours")),
        ],
      });

      // One field has German already. The other stays without it.
      const german = { ...PRODUCT, title: [...PRODUCT.title, entry("de-DE", "Stahlflasche")] };
      expect(await studio.upload(german, "de-DE")).toMatchObject({ matched: 1, imported: 1 });
      expect(await readTranslations(projectId, "de-DE")).toEqual({
        "sanity.k.title": { text: "Stahlflasche", status: "approved" },
      });
      expect((await studio.write(german, "de-DE")).translatedKeyCount).toBe(1);
      expect(documents.get(`drafts.${PRODUCT._id}`)).toMatchObject({
        title: german.title,
        tagline: PRODUCT.tagline,
      });
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.sanity
  it(
    "writes only approved text for a project that delivers approved translations",
    async () => {
      const { projectId, documents, studio } = await newStudio(undefined, POST);
      await db
        .update(schema.projects)
        .set({ deliveryRequirement: "approved" })
        .where(eq(schema.projects.id, projectId));
      await studio.waitForJob((await studio.translate(POST)).jobId);
      await expect(studio.write(POST)).rejects.toThrow("No fr-FR translations are ready");
      expect([...documents.values()]).toEqual([POST]);

      const [title] = await db
        .select({ id: schema.projectTranslationKeys.id })
        .from(schema.projectTranslationKeys)
        .where(
          and(
            eq(schema.projectTranslationKeys.projectId, projectId),
            eq(schema.projectTranslationKeys.key, "sanity.k.title"),
          ),
        );
      await db
        .update(schema.projectTranslations)
        .set({ status: "approved" })
        .where(eq(schema.projectTranslations.translationKeyId, title!.id));
      expect((await studio.write(POST)).translatedKeyCount).toBe(1);
      const french = frenchPost(documents);
      expect(french.title).toBe(machine(POST.title));
      expect(paragraphs(french.body)).toEqual(paragraphs(POST.body));
    },
    TEST_TIMEOUT_MS,
  );

  // @journey connect.plugin.sanity
  it(
    "gives a key the rights of its owner, and no rights once it is revoked",
    async () => {
      const page = getE2ePage();
      await page.context().clearCookies();
      const admin = await loginAsAdmin(page);
      const { projectId, organizationId } = await provisionNativeProjectFixture(
        admin,
        "Sanity Studio keys E2E",
      );
      const { keyName, secret } = await createApiKey(page, admin);
      const studio = sanityStudio(secret, projectId);
      const { jobId } = await studio.translate(POST);
      await studio.waitForJob(jobId);

      const answers = async (key: string) => {
        const other = studio.withKey(key);
        return {
          translate: await codeOf(other.translate(POST)),
          readJob: await codeOf(other.readJob(jobId)),
          write: await codeOf(other.write(POST)),
          upload: await codeOf(other.upload(FRENCH_PRODUCT)),
        };
      };
      const hidden = {
        translate: "sanity_project_not_found",
        readJob: "translation_job_not_found",
        write: "sanity_project_not_found",
        upload: "sanity_project_not_found",
      };
      const refused = Object.fromEntries(Object.keys(hidden).map((action) => [action, REFUSED]));
      expect(await answers("hl_wrong")).toEqual(refused);
      await revokeApiKey(page, keyName);
      expect(await answers(secret)).toEqual(refused);

      // A translator may write the translations to Sanity, but not change source text or import.
      const { identity: translator } = await signInMember(page, admin, "translator");
      const translatorKey = (await createApiKey(page, translator)).secret;
      expect(
        await codeOf(studio.withKey(translatorKey).translate({ ...POST, title: "Tides, again" })),
      ).toBe("source_upload_forbidden");
      expect(await answers(translatorKey)).toMatchObject({
        readJob: "allowed",
        write: "allowed",
        upload: "translation_import_forbidden",
      });

      // Someone of the workspace who is not in the team that has the project.
      const { identity: outsider } = await signInMember(page, admin, "developer");
      const outsiderKey = (await createApiKey(page, outsider)).secret;
      const [hiddenTeam] = await db
        .insert(schema.teams)
        .values({ organizationId, name: "Press", slug: "press" })
        .returning();
      await db
        .update(schema.projects)
        .set({ teamId: hiddenTeam!.id })
        .where(eq(schema.projects.id, projectId));
      expect(await answers(outsiderKey)).toEqual(hidden);
      expect((await studio.withKey(outsiderKey).connect()).projects).toEqual([]);

      expect(await answers(await createOtherWorkspaceKey(page))).toEqual(hidden);
    },
    TEST_TIMEOUT_MS,
  );
});
