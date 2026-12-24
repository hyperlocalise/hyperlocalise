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
 * Works on what surrounds the strings with an API key: glossary terms, translators' queries, source
 * files, a project's content sync and its over-the-air distributions. Every write is checked in the
 * database, and every route refuses a key that may not use it and a key of another workspace.
 */
import { randomUUID } from "node:crypto";

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vite-plus/test";

import { issueDetailPanelMessages } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/_components/issue-detail/issue-detail-panel.messages";
import { issueSheetSharedMessages as shared } from "@/app/[lang]/(authenticated)/org/[organizationSlug]/projects/[projectId]/issue-sheet/_components/issue-sheet-shared.messages";
import { db, schema } from "@/lib/database/client";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import { seedTranslations, signInMember } from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import { localIds, readGlossary, seedGlossary } from "../helpers/library-fixture";
import { fileRow, openFilesPage } from "../helpers/project-files";
import { countProjectContent } from "../helpers/project-template-fixture";
import {
  createApiKey,
  createOtherWorkspaceKey,
  expectRefused,
  jsonRequest,
  publicApiDelete,
  publicApiJson,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { provisionProjectWithStrings } from "../helpers/public-jobs-fixture";
import {
  addQuery,
  openQuery,
  readQuery,
  setQueryField,
  signInWithProject,
} from "../helpers/query-fixture";
import { createDistribution, provisionReleasesFixture } from "../helpers/releases-fixture";
import { uiText } from "../helpers/ui-text";

const TEST_TIMEOUT_MS = 300_000;

type Pagination = { limit: number; offset: number; total: number };
type ApiTerm = {
  id: string;
  conceptId: string;
  locale: string;
  term: string;
  status: string;
  reviewStatus: string;
};
type ApiQuery = {
  id: string;
  identifier: string;
  projectId: string;
  title: string;
  description: string;
  issueType: string;
  status: string;
  priority: string | null;
  targetLocale: string | null;
  resolvedAt: string | null;
};
type ApiSourceFile = { id: string; path: string; branch: string };

describe("terms, queries and files through the public API", () => {
  useE2eBrowser();

  // @journey dev.terms
  it(
    "lists, adds and deletes glossary terms",
    async () => {
      const page = getE2ePage();
      const otherKey = await createOtherWorkspaceKey(page);
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { organizationId } = await localIds(identity);
      const { secret } = await createApiKey(page, identity);
      const { secret: readOnly } = await createApiKey(page, identity, ["files:read"]);
      const { secret: jobsOnly } = await createApiKey(page, identity, ["jobs:read"]);
      const glossary = await seedGlossary(organizationId, {
        localeCoverage: ["fr-FR", "de-DE"],
        concepts: {
          cart: { "en-US": "cart", "fr-FR": "panier" },
          checkout: { "en-US": "checkout", "fr-FR": "paiement" },
        },
      });
      const termsPath = `/v1/glossaries/${glossary.id}/terms`;
      const listTerms = async (query = "") => {
        const { terms, pagination } = await publicApiJson<{
          terms: ApiTerm[];
          pagination: Pagination;
        }>(readOnly, `${termsPath}${query}`);
        return { texts: terms.map(({ term }) => term), total: pagination.total, terms };
      };
      const addTerm = async (body: object) => {
        const { term } = await publicApiJson<{ term: ApiTerm }>(
          secret,
          termsPath,
          201,
          jsonRequest("POST", body),
        );
        return term;
      };

      // By concept, then by language.
      expect(await listTerms()).toMatchObject({
        texts: ["cart", "panier", "checkout", "paiement"],
        total: 4,
      });
      expect(await listTerms("?locale=fr-FR")).toMatchObject({
        texts: ["panier", "paiement"],
        total: 2,
      });
      expect(await listTerms("?limit=2&offset=2")).toMatchObject({
        texts: ["checkout", "paiement"],
        total: 4,
      });
      expect((await listTerms("?search=panier")).texts).toContain("panier");

      // A term without a concept starts one, in the glossary's source language.
      const refund = await addTerm({
        locale: "en-US",
        term: "refund",
        definition: "Money given back",
      });
      expect(refund).toMatchObject({
        term: "refund",
        status: "preferred",
        reviewStatus: "approved",
      });
      const french = await addTerm({
        conceptId: refund.conceptId,
        locale: "fr-FR",
        term: "remboursement",
      });
      expect(french.conceptId).toBe(refund.conceptId);
      expect(await readGlossary(glossary.id)).toEqual({
        cart: { "en-US": "cart", "fr-FR": "panier" },
        checkout: { "en-US": "checkout", "fr-FR": "paiement" },
        refund: { "en-US": "refund", "fr-FR": "remboursement" },
      });

      const stored = await readGlossary(glossary.id);
      const again = { conceptId: refund.conceptId, locale: "fr-FR", term: "remboursement" };
      for (const [body, status, error] of [
        [again, 409, "glossary_term_exists"],
        [{ ...again, conceptId: randomUUID() }, 404, "glossary_concept_not_found"],
        [{ locale: "fr-FR", term: "seul" }, 400, "invalid_body"],
        [{ locale: "en-US", term: "" }, 400, "invalid_body"],
        [{ locale: "en-US", term: "x", status: "best" }, 400, "invalid_body"],
      ] as const) {
        await expectRefused(secret, termsPath, jsonRequest("POST", body), status, error);
      }
      const newTerm = jsonRequest("POST", { locale: "en-US", term: "refused" });
      const frenchPath = `${termsPath}/${french.id}`;
      await expectRefused(readOnly, termsPath, newTerm, 403, "forbidden");
      await expectRefused(readOnly, frenchPath, { method: "DELETE" }, 403, "forbidden");
      await expectRefused(jobsOnly, termsPath, undefined, 403, "forbidden");
      for (const [path, init] of [
        [termsPath, undefined],
        [termsPath, newTerm],
        [frenchPath, { method: "DELETE" }],
      ] as const) {
        await expectRefused(otherKey, path, init, 404, "glossary_not_found");
      }
      // This glossary is the whole workspace's. A translator's key changes their team's only.
      const { identity: translator } = await signInMember(page, identity, "translator");
      const { secret: translatorKey } = await createApiKey(page, translator);
      await expectRefused(translatorKey, termsPath, newTerm, 403, "forbidden");
      expect(await readGlossary(glossary.id)).toEqual(stored);

      await publicApiDelete(secret, frenchPath);
      expect((await readGlossary(glossary.id)).refund).toEqual({ "en-US": "refund" });
      await expectRefused(secret, frenchPath, { method: "DELETE" }, 404, "glossary_term_not_found");
      // The last term takes its concept along.
      await publicApiDelete(secret, `${termsPath}/${refund.id}`);
      expect(
        await db.$count(
          schema.glossaryConcepts,
          eq(schema.glossaryConcepts.glossaryId, glossary.id),
        ),
      ).toBe(2);
      expect((await listTerms()).total).toBe(4);
    },
    TEST_TIMEOUT_MS,
  );

  // The API only reads queries. People change and close them in the app.
  // @journey dev.query
  it(
    "reads a query as people work on it in the app, until it is closed",
    async () => {
      const otherKey = await createOtherWorkspaceKey(getE2ePage());
      const { page, admin, project } = await signInWithProject();
      const { secret } = await createApiKey(page, admin.identity, ["files:read"]);
      const { secret: jobsOnly } = await createApiKey(page, admin.identity, ["jobs:read"]);
      const query = await addQuery(project, {
        title: "What does Save do here?",
        description: "Button or menu item?",
        issueType: "context_request",
        targetLocale: "fr-FR",
      });
      const other = await addQuery(project, { title: "Is the brand name translated?" });
      const queryPath = `/v1/queries/${query.id}`;
      const readFromApi = async (id = query.id) =>
        (await publicApiJson<{ query: ApiQuery }>(secret, `/v1/queries/${id}`)).query;
      const listQueries = async (filters: Record<string, string> = {}) => {
        const search = new URLSearchParams({ projectId: project.projectId, ...filters });
        const { queries } = await publicApiJson<{ queries: ApiQuery[] }>(
          secret,
          `/v1/queries?${search}`,
        );
        return queries.map(({ id }) => id).toSorted();
      };

      const opened = await readFromApi();
      expect(opened).toMatchObject({
        projectId: project.projectId,
        title: query.title,
        description: "Button or menu item?",
        issueType: "context_request",
        targetLocale: "fr-FR",
        status: "open",
        resolvedAt: null,
      });
      // People know a query by its short name, so the route takes that too.
      expect(await readFromApi(opened.identifier)).toEqual(opened);
      expect(await listQueries()).toEqual([query.id, other.id].toSorted());
      expect(await listQueries({ locale: "fr-FR" })).toEqual([query.id]);
      expect(await listQueries({ search: "brand name" })).toEqual([other.id]);

      await openQuery(page, project, query);
      await setQueryField(page, issueDetailPanelMessages.fieldPriority, "P1");
      await setQueryField(
        page,
        issueDetailPanelMessages.fieldStatus,
        uiText(shared.statusInProgress),
      );
      expect(await readFromApi()).toMatchObject({ status: "in_progress", priority: "P1" });
      expect(await listQueries({ status: "in_progress", priority: "P1" })).toEqual([query.id]);

      await setQueryField(
        page,
        issueDetailPanelMessages.fieldStatus,
        uiText(shared.statusResolved),
      );
      const closed = await readFromApi();
      expect(closed.status).toBe("resolved");
      expect(closed.resolvedAt).not.toBeNull();
      expect(await listQueries({ status: "resolved" })).toEqual([query.id]);
      expect(await listQueries({ status: "open" })).toEqual([other.id]);

      const saved = await readQuery(query.id);
      await expectRefused(
        secret,
        queryPath,
        jsonRequest("PATCH", { status: "open" }),
        405,
        "method_not_allowed",
      );
      expect(await readQuery(query.id)).toEqual(saved);
      await expectRefused(secret, "/v1/queries?status=closed", undefined, 400, "invalid_query");
      for (const path of ["/v1/queries", queryPath]) {
        await expectRefused(jobsOnly, path, undefined, 403, "forbidden");
      }
      await expectRefused(otherKey, queryPath, undefined, 404, "query_not_found");
      const { queries } = await publicApiJson<{ queries: ApiQuery[] }>(otherKey, "/v1/queries");
      expect(queries).toEqual([]);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.file
  it(
    "moves a source file with its translations, then deletes it",
    async () => {
      const otherKey = await createOtherWorkspaceKey(getE2ePage());
      const { page, identity, project, writer } = await provisionProjectWithStrings(
        { greeting: "Hello", farewell: "Goodbye" },
        { sourcePath: "locales/old.json" },
      );
      await uploadSourceFile(
        writer,
        project.projectId,
        "locales/taken.json",
        JSON.stringify({ taken: "Taken" }),
      );
      await waitForStrings(writer, project.projectId, "locales/taken.json", 1);
      await seedTranslations(project, "fr-FR", {
        greeting: { text: "Bonjour", status: "approved" },
      });
      const { secret: readOnly } = await createApiKey(page, identity, ["files:read"]);
      const { secret: jobsOnly } = await createApiKey(page, identity, ["jobs:read"]);
      const filesPath = `/v1/projects/${project.projectId}/source-files`;
      const listFiles = async (query = "") => {
        const { sourceFiles } = await publicApiJson<{ sourceFiles: ApiSourceFile[] }>(
          readOnly,
          `${filesPath}${query}`,
        );
        return sourceFiles;
      };
      const readRows = () =>
        db
          .select({
            key: schema.projectTranslationKeys.key,
            path: schema.repositorySourceFiles.sourcePath,
            french: schema.projectTranslations.text,
          })
          .from(schema.projectTranslationKeys)
          .innerJoin(
            schema.repositorySourceFiles,
            eq(
              schema.repositorySourceFiles.id,
              schema.projectTranslationKeys.repositorySourceFileId,
            ),
          )
          .leftJoin(
            schema.projectTranslations,
            eq(schema.projectTranslations.translationKeyId, schema.projectTranslationKeys.id),
          )
          .where(eq(schema.projectTranslationKeys.projectId, project.projectId))
          .orderBy(schema.projectTranslationKeys.key);

      expect((await listFiles()).map(({ path }) => path)).toEqual([
        "locales/old.json",
        "locales/taken.json",
      ]);
      const [file] = await listFiles("?path=locales/old.json");
      const filePath = `${filesPath}/${file!.id}`;
      expect(file).toMatchObject({ path: "locales/old.json", branch: "main" });
      const read = await publicApiJson<{ sourceFile: ApiSourceFile }>(readOnly, filePath);
      expect(read.sourceFile).toEqual(file);

      const before = await readRows();
      const move = (sourcePath: string) => jsonRequest("PATCH", { sourcePath });
      const remove = { method: "DELETE" };
      await expectRefused(writer, filePath, move("locales/taken.json"), 409, "source_path_taken");
      await expectRefused(
        writer,
        filePath,
        move("locales/old.xlsx"),
        400,
        "source_path_format_mismatch",
      );
      for (const init of [move("locales/new.json"), remove]) {
        await expectRefused(readOnly, filePath, init, 403, "forbidden");
        await expectRefused(otherKey, filePath, init, 404, "project_not_found");
      }
      for (const path of [filesPath, filePath]) {
        await expectRefused(jobsOnly, path, undefined, 403, "forbidden");
        await expectRefused(otherKey, path, undefined, 404, "project_not_found");
      }
      expect(await readRows()).toEqual(before);

      const moved = await publicApiJson<{ sourceFile: ApiSourceFile }>(
        writer,
        filePath,
        200,
        move("shop/checkout.json"),
      );
      expect(moved.sourceFile).toMatchObject({ id: file!.id, path: "shop/checkout.json" });
      expect(await readRows()).toEqual([
        { key: "farewell", path: "shop/checkout.json", french: null },
        { key: "greeting", path: "shop/checkout.json", french: "Bonjour" },
        { key: "taken", path: "locales/taken.json", french: null },
      ]);
      await openFilesPage(page, project, "shop/checkout.json");
      expect(await fileRow(page, "locales/old.json").count()).toBe(0);

      await publicApiDelete(writer, filePath);
      expect(await readRows()).toEqual([
        { key: "taken", path: "locales/taken.json", french: null },
      ]);
      expect(await countProjectContent(project.projectId)).toMatchObject({ files: 1, strings: 1 });
      expect((await listFiles()).map(({ path }) => path)).toEqual(["locales/taken.json"]);
      await expectRefused(writer, filePath, undefined, 404, "source_file_not_found");
      await expectRefused(writer, filePath, remove, 404, "source_file_not_found");
      await openFilesPage(page, project, "locales/taken.json");
      expect(await fileRow(page, "shop/checkout.json").count()).toBe(0);
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.sync
  it(
    "reads a project's content sync with its runs, and its over-the-air distributions",
    async () => {
      const page = getE2ePage();
      const otherKey = await createOtherWorkspaceKey(page);
      await page.context().clearCookies();
      const identity = await loginAsAdmin(page);
      const { secret } = await createApiKey(page, identity, ["files:read"]);
      const { secret: jobsOnly } = await createApiKey(page, identity, ["jobs:read"]);
      const project = await provisionReleasesFixture(identity);
      const empty = await provisionNativeProjectFixture(identity, "Nothing yet");
      const { organizationId, projectId } = project;
      const pathOf = (id: string, route: string) => `/v1/projects/${id}/${route}`;

      const [sync] = await db
        .insert(schema.projectContentSyncs)
        .values({
          organizationId,
          projectId,
          schedule: "daily",
          syncConfig: { provider: "github", branch: "main" },
        })
        .returning();
      const startedAt = new Date("2031-01-01T08:00:00Z");
      const pullRequestUrl = "https://github.com/acme/shop/pull/7";
      await db.insert(schema.projectContentSyncRuns).values([
        {
          organizationId,
          projectId,
          syncId: sync!.id,
          trigger: "scheduled",
          status: "succeeded",
          summary: { provider: "github", pushed: { pullRequestUrl } },
          startedAt,
          completedAt: startedAt,
          createdAt: startedAt,
        },
        {
          organizationId,
          projectId,
          syncId: sync!.id,
          trigger: "manual",
          status: "failed",
          errorCode: "repository_not_found",
          errorMessage: "The repository is gone",
          startedAt: new Date("2031-01-02T08:00:00Z"),
          createdAt: new Date("2031-01-02T08:00:00Z"),
        },
      ]);
      const { contentSync } = await publicApiJson<{
        contentSync: { sync: object; runs: object[] };
      }>(secret, pathOf(projectId, "content-sync"));
      expect(contentSync.sync).toMatchObject({
        id: sync!.id,
        provider: "github",
        schedule: "daily",
        config: { provider: "github", branch: "main" },
      });
      // The latest run first.
      expect(contentSync.runs).toMatchObject([
        {
          trigger: "manual",
          status: "failed",
          errorCode: "repository_not_found",
          pullRequestUrl: null,
        },
        { trigger: "scheduled", status: "succeeded", provider: "github", pullRequestUrl },
      ]);
      expect(await publicApiJson(secret, pathOf(empty.projectId, "content-sync"))).toEqual({
        contentSync: { sync: null, runs: [] },
      });

      const live = await createDistribution(page, project, { name: "Web app" });
      const revoked = await createDistribution(page, project, { name: "Old app" });
      await db
        .update(schema.otaDistributions)
        .set({ revokedAt: startedAt })
        .where(eq(schema.otaDistributions.id, revoked.id));
      const { distributions } = await publicApiJson<{ distributions: object[] }>(
        secret,
        pathOf(projectId, "ota-distributions"),
      );
      expect(distributions).toMatchObject([
        {
          id: live.id,
          name: "Web app",
          format: "json",
          branchName: "main",
          publicHash: live.publicHash,
          manifestUrl: expect.stringContaining(`/ota/${live.publicHash}/manifest.json`),
          revokedAt: null,
        },
        // Apps can no longer load it, so it has no address.
        { id: revoked.id, name: "Old app", manifestUrl: null, revokedAt: expect.any(String) },
      ]);
      expect(await publicApiJson(secret, pathOf(empty.projectId, "ota-distributions"))).toEqual({
        distributions: [],
      });

      for (const route of ["content-sync", "ota-distributions"]) {
        const path = pathOf(projectId, route);
        await expectRefused(jobsOnly, path, undefined, 403, "forbidden");
        await expectRefused(otherKey, path, undefined, 404, "project_not_found");
      }
    },
    TEST_TIMEOUT_MS,
  );
});
