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
 * What a release script or a request form does with an API key: stops on QA errors, looks strings
 * up in bulk, and labels projects with the workspace's own fields.
 */
import { asc, eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";
import { DEFAULT_QA_POLICY } from "@/packages/qa/setting-checks/qa-policy";

import { getE2ePage, loginAsAdmin, useE2eBrowser } from "../fixtures/browser";
import {
  provisionEditorFixture,
  SAVED,
  seedSourceFile,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { localIds } from "../helpers/library-fixture";
import {
  createApiKey,
  createOtherWorkspaceKey,
  expectRefused,
  jsonRequest,
  publicApiJson,
  publicApiRequest,
} from "../helpers/public-api";
import {
  changeTranslation,
  ignoreWithReason,
  readRunFindings,
  readRuns,
  runScan,
  seedStuckScan,
} from "../helpers/qa-findings-fixture";

const TEST_TIMEOUT_MS = 300_000;

type ApiFinding = {
  id: string;
  key: string;
  locale: string;
  checkType: string;
  severity: string;
  status: string;
  outdated: boolean;
};
type ApiRun = { id: string; status: string; errorCount: number; errorCode: string | null };
type Findings = { runId: string | null; findings: ApiFinding[]; pagination: { total: number } };
type Search = {
  strings: Array<{ id: string; key: string }>;
  missingKeys: string[];
  pagination: { total: number };
};
type Option = { id: string; value: string };
type CustomField = { id: string; key: string; name: string; options: Option[] };
type FieldValues = { customFields: Array<{ key: string; value: unknown }> };

/** Signs in a new admin and returns a key of theirs with every scope. */
async function signInWithKey() {
  const page = getE2ePage();
  await page.context().clearCookies();
  const admin = await loginAsAdmin(page);
  const { secret } = await createApiKey(page, admin);
  return { page, admin, secret };
}

/** The findings as `key locale`, sorted. */
function named(findings: readonly Pick<ApiFinding, "key" | "locale">[]) {
  return findings.map(({ key, locale }) => `${key} ${locale}`).sort();
}

describe("QA results, search and custom fields in the public API", () => {
  useE2eBrowser();

  // @journey dev.search
  it(
    "gives a release script the open QA errors of the last finished scan, in the key's languages",
    async () => {
      const { page, admin, secret } = await signInWithKey();
      const { project, file } = await provisionEditorFixture(
        admin,
        [
          {
            key: "trial.length",
            sourceText: "Your trial lasts 14 days",
            text: "Votre essai dure 15 jours",
          },
          {
            key: "trial.price",
            sourceText: "Then pay 20 euros",
            text: "Puis payez 30 euros",
          },
          { key: "trial.start", sourceText: "Start now", text: "Commencez" },
        ],
        { targetLocales: ["fr-FR", "de-DE"] },
      );
      await seedTranslations(project, "de-DE", {
        "trial.length": { text: "Ihr Test dauert 15 Tage", status: "needs_review" },
        "trial.price": { text: "Danach zahlen Sie 20 Euro", status: "needs_review" },
      });
      await db
        .update(schema.projects)
        .set({
          qaCheckPolicy: {
            ...DEFAULT_QA_POLICY,
            numbers_mismatch: { enabled: true, severity: "error" },
          },
        })
        .where(eq(schema.projects.id, project.projectId));
      const qaPath = `/v1/projects/${project.projectId}/qa`;
      const errors = (query = "", key = secret) =>
        publicApiJson<Findings>(key, `${qaPath}/findings?severity=error${query}`);

      // No scan has finished, which is not the same as a clean one: there is no run to name.
      const runningId = await seedStuckScan(project);
      expect(await errors()).toMatchObject({ runId: null, findings: [] });
      const { run: running } = await publicApiJson<{ run: ApiRun }>(
        secret,
        `${qaPath}/runs/${runningId}`,
      );
      expect(running.status).toBe("running");
      await db
        .update(schema.translationQaRuns)
        .set({ status: "failed", errorCode: "scan_failed", errorMessage: "Stopped by the test" })
        .where(eq(schema.translationQaRuns.id, runningId));
      expect(await errors()).toMatchObject({ runId: null, findings: [] });

      const run = await runScan(page, project);
      // The last one has no German text, which is an error too.
      const french = ["trial.length fr-FR", "trial.price fr-FR"];
      const german = ["trial.length de-DE", "trial.start de-DE"];
      const first = await errors();
      expect(first.runId).toBe(run.id);
      expect(named(first.findings)).toEqual([...german, ...french].sort());
      const stored = await readRunFindings(run.id);
      expect(first.findings.map(({ id }) => id).sort()).toEqual(
        stored
          .filter(({ severity }) => severity === "error")
          .map(({ id }) => id)
          .sort(),
      );
      const { settings } = await publicApiJson<{
        settings: { checkPolicy: Record<string, unknown>; lastScanAt: string | null };
      }>(secret, `${qaPath}/settings`);
      expect(settings.checkPolicy.numbers_mismatch).toMatchObject({
        enabled: true,
        severity: "error",
      });

      // Ignored on the QA page: no longer open, and still there for those who ask.
      await ignoreWithReason(page, "trial.price", "The price differs by country");
      await vi.waitFor(async () => {
        const [ignored] = (await readRunFindings(run.id)).filter(
          ({ key, status }) => key === "trial.price" && status === "ignored",
        );
        expect(ignored).toBeDefined();
      }, SAVED);
      expect(named((await errors()).findings)).toEqual([...german, french[0]].sort());
      expect(named((await errors("&status=ignored")).findings)).toEqual(["trial.price fr-FR"]);

      // A failed scan after it takes nothing away, and is listed as failed.
      const failedId = await seedStuckScan(project, { lastProgressAt: new Date() });
      await db
        .update(schema.translationQaRuns)
        .set({ status: "failed", errorCode: "scan_failed", completedAt: new Date() })
        .where(eq(schema.translationQaRuns.id, failedId));
      expect((await errors()).runId).toBe(run.id);
      const { runs } = await publicApiJson<{ runs: ApiRun[] }>(secret, `${qaPath}/runs`);
      expect(runs.map(({ id, status }) => ({ id, status }))).toEqual(
        (await readRuns(project.projectId)).map(({ id, status }) => ({ id, status })),
      );
      expect(runs[0]).toMatchObject({ id: failedId, status: "failed", errorCode: "scan_failed" });

      // Someone whose team works in French only.
      await signInMember(page, admin, "translator");
      const { secret: frenchKey } = await createApiKey(page, admin);
      await db
        .update(schema.projects)
        .set({ owningTeamLocales: ["fr-FR"] })
        .where(eq(schema.projects.id, project.projectId));
      expect(named((await errors("", frenchKey)).findings)).toEqual(["trial.length fr-FR"]);
      expect((await errors("&locale=de-DE", frenchKey)).findings).toEqual([]);
      const { translations } = await publicApiJson<{ translations: Array<{ locale: string }> }>(
        frenchKey,
        `/v1/projects/${project.projectId}/translations`,
      );
      expect([...new Set(translations.map(({ locale }) => locale))]).toEqual(["fr-FR"]);
      expect(named((await errors()).findings)).toEqual([...german, french[0]].sort());

      // The text was corrected: the finding waits for the next scan.
      await changeTranslation(file.keyIds["trial.length"]!, "Votre essai dure 14 jours");
      expect(named((await errors()).findings)).toEqual(german);
      expect(
        (await errors("&includeOutdated=true&locale=fr-FR")).findings.map(({ key, outdated }) => ({
          key,
          outdated,
        })),
      ).toEqual([{ key: "trial.length", outdated: true }]);

      const otherKey = await createOtherWorkspaceKey(page);
      for (const path of ["settings", "runs", `runs/${run.id}`, "findings"]) {
        const response = await publicApiRequest(otherKey, `${qaPath}/${path}`);
        await response.body?.cancel();
        expect(response.status, path).toBe(404);
      }
    },
    TEST_TIMEOUT_MS,
  );

  // @journey dev.search
  it(
    "looks up a thousand keys in one search, page by page, and names the missing ones",
    async () => {
      const { page, admin, secret } = await signInWithKey();
      const keys = Array.from({ length: 999 }, (_, index) => `item.${index + 1}`);
      const { project } = await provisionEditorFixture(admin, [
        ...keys.map((key) => ({ key, sourceText: `Text of ${key}` })),
        { key: "item_100%", sourceText: "Everything" },
      ]);
      await seedSourceFile(project, "legal/terms.json", [
        { key: "legal.terms", sourceText: "Text of the terms" },
      ]);
      const path = `/v1/projects/${project.projectId}/strings/search`;
      const search = (body: object) =>
        publicApiJson<Search>(secret, path, 200, jsonRequest("POST", body));

      const found: string[] = [];
      for (const offset of [0, 400, 800]) {
        const answer = await search({ keys: [...keys, "item.gone"], limit: 400, offset });
        expect(answer.missingKeys).toEqual(["item.gone"]);
        expect(answer.pagination.total).toBe(999);
        found.push(...answer.strings.map(({ key }) => key));
      }
      expect(found).toHaveLength(999);
      expect(new Set(found)).toEqual(new Set(keys));

      // `_` and `%` are letters of the key here, not wildcards.
      const prefixed = await search({ keyPrefix: "item_100%" });
      expect(prefixed.strings.map(({ key }) => key)).toEqual(["item_100%"]);
      const inFile = await search({ search: "TEXT OF", filePath: "legal/terms.json" });
      expect(inFile.strings.map(({ key }) => key)).toEqual(["legal.terms"]);

      await expectRefused(
        secret,
        path,
        jsonRequest("POST", { keys: [...keys, "one", "two"] }),
        400,
        "invalid_body",
      );
      await expectRefused(
        await createOtherWorkspaceKey(page),
        path,
        jsonRequest("POST", { keys: ["item.1"] }),
        404,
        "project_not_found",
      );
    },
    TEST_TIMEOUT_MS,
  );

  // @journey project.edit.fields
  it(
    "labels projects with a workspace's own fields, and keeps the labels when an option is renamed",
    async () => {
      const { page, admin, secret } = await signInWithKey();
      const { organizationId } = await localIds(admin);
      const createField = async (body: object) => {
        const { customField } = await publicApiJson<{ customField: CustomField }>(
          secret,
          "/v1/custom-fields",
          201,
          jsonRequest("POST", body),
        );
        return customField;
      };
      const markets = await createField({
        key: "markets",
        name: "Markets",
        type: "multi_select",
        options: [{ value: "EU" }, { value: "LATAM" }, { value: "APAC" }],
      });
      await createField({ key: "request_ref", name: "Request", type: "text" });
      await createField({ key: "due", name: "Due", type: "date" });
      const [eu, latam, apac] = markets.options as [Option, Option, Option];

      const newProject = (name: string, customFields: object) => ({
        name,
        sourceLocale: "en-US",
        targetLocales: ["fr-FR"],
        customFields,
      });
      const { project } = await publicApiJson<{ project: { id: string } }>(
        secret,
        "/v1/projects",
        201,
        jsonRequest(
          "POST",
          newProject("Pricing page", { request_ref: "REQ-1042", markets: ["eu", latam.id] }),
        ),
      );
      const valuesPath = `/v1/projects/${project.id}/custom-fields`;
      const readValues = async () => {
        const { customFields } = await publicApiJson<FieldValues>(secret, valuesPath);
        return Object.fromEntries(customFields.map(({ key, value }) => [key, value]));
      };
      expect(await readValues()).toEqual({ request_ref: "REQ-1042", markets: [eu, latam] });

      // One wrong value, and there is no project.
      const refused = await expectRefused(
        secret,
        "/v1/projects",
        jsonRequest("POST", newProject("Never made", { request_ref: "R", markets: ["Mars"] })),
        400,
        "invalid_body",
      );
      expect(refused.status).toBe(400);
      const projects = await db
        .select({ name: schema.projects.name })
        .from(schema.projects)
        .where(eq(schema.projects.organizationId, organizationId));
      expect(projects).toEqual([{ name: "Pricing page" }]);

      // Rename one option, add one, and leave out Latin America, which the project had chosen.
      await publicApiJson(
        secret,
        "/v1/custom-fields/markets",
        200,
        jsonRequest("PATCH", {
          options: [
            { id: eu.id, value: "Europe" },
            { id: apac.id, value: "APAC" },
            { value: "MEA" },
          ],
        }),
      );
      expect(await readValues()).toEqual({
        request_ref: "REQ-1042",
        markets: [{ id: eu.id, value: "Europe" }],
      });
      const { options } = await publicApiJson<{ options: Option[] }>(
        secret,
        "/v1/custom-fields/markets/options",
      );
      expect(options.map(({ value }) => value)).toEqual(["Europe", "APAC", "MEA"]);
      const storedOptions = await db
        .select({ value: schema.customFieldOptions.value })
        .from(schema.customFieldOptions)
        .where(eq(schema.customFieldOptions.fieldId, markets.id))
        .orderBy(asc(schema.customFieldOptions.position));
      expect(storedOptions).toEqual(options.map(({ value }) => ({ value })));

      // A change with one wrong value changes nothing. `null` clears one, and the rest stay.
      await expectRefused(
        secret,
        valuesPath,
        jsonRequest("PUT", { customFields: { request_ref: "REQ-7", due: "31/12/2026" } }),
        400,
        "invalid_body",
      );
      expect((await readValues()).request_ref).toBe("REQ-1042");
      await publicApiJson(
        secret,
        valuesPath,
        200,
        jsonRequest("PUT", { customFields: { request_ref: null, due: "2026-12-31" } }),
      );
      expect(await readValues()).toEqual({
        due: "2026-12-31",
        markets: [{ id: eu.id, value: "Europe" }],
      });

      const otherKey = await createOtherWorkspaceKey(page);
      await expectRefused(otherKey, valuesPath, undefined, 404, "project_not_found");
      await expectRefused(
        otherKey,
        `/v1/custom-fields/${markets.id}`,
        undefined,
        404,
        "custom_field_not_found",
      );
      const removed = await publicApiRequest(secret, "/v1/custom-fields/markets", {
        method: "DELETE",
      });
      expect(removed.status).toBe(204);
      expect(await readValues()).toEqual({ due: "2026-12-31" });
    },
    TEST_TIMEOUT_MS,
  );
});
