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

import { eq } from "drizzle-orm";
import { describe, expect, it, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import { e2eUrl, organizationPath } from "../constants";
import {
  getE2ePage,
  loginAsAdmin,
  loginAsIdentity,
  provisionWorkspaceIdentity,
  useE2eBrowser,
} from "../fixtures/browser";
import {
  readTranslations,
  seedTranslations,
  signInMember,
} from "../helpers/content-editor-fixture";
import { provisionNativeProjectFixture } from "../helpers/issue-sheet-fixture";
import {
  BACKGROUND_WORK,
  createApiKey,
  publicApiJson,
  publicApiRequest,
  revokeApiKey,
  uploadSourceFile,
  waitForStrings,
} from "../helpers/public-api";
import { readSourceFiles } from "../helpers/project-files";

describe("public API", () => {
  useE2eBrowser();

  // @journey dev.key
  it("accepts a key until it is revoked, and refuses a missing or unknown one", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const { keyName, secret } = await createApiKey(page, identity);

    const { principal } = await publicApiJson<{
      principal: { organizationId: string; permissions: string[] };
    }>(secret, "/v1/me");
    const [organization] = await db
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, identity.organizationSlug));
    expect(principal.organizationId).toBe(organization!.id);
    expect(principal.permissions).toContain("projects:read");

    expect((await publicApiRequest(null, "/v1/me")).status).toBe(401);
    expect((await publicApiRequest(`hl_${randomUUID()}`, "/v1/me")).status).toBe(401);

    await revokeApiKey(page, keyName);
    expect((await publicApiRequest(secret, "/v1/me")).status).toBe(401);
  }, 180_000);

  // @journey dev.key.workspace
  it("shows a key its own workspace's projects only", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const other = await provisionWorkspaceIdentity();
    // The project fixture needs the owner's local user row, which first sign-in creates.
    await loginAsIdentity(page, other);
    const otherProject = await provisionNativeProjectFixture(other, "Isolated API E2E");
    await page.context().clearCookies();

    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "API E2E");
    const { secret } = await createApiKey(page, identity);

    const { projects } = await publicApiJson<{ projects: Array<{ id: string }> }>(
      secret,
      "/v1/projects",
    );
    expect(projects.map((item) => item.id)).toEqual([project.projectId]);

    const otherPath = `/v1/projects/${otherProject.projectId}`;
    for (const path of [otherPath, `${otherPath}/strings`]) {
      expect((await publicApiRequest(secret, path)).status, path).toBe(404);
    }
    const form = new FormData();
    form.set("projectId", otherProject.projectId);
    form.set("sourcePath", "locales/en.json");
    form.set("file", new Blob(['{"a":"b"}'], { type: "application/json" }), "en.json");
    const upload = await publicApiRequest(secret, "/v1/files", { method: "POST", body: form });
    expect(upload.status).toBe(404);
  }, 240_000);

  // @journey dev.key.role
  it("refuses a translator's and a reviewer's key that would change source files", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const admin = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(admin, "API roles E2E");
    const { secret } = await createApiKey(page, admin);
    const sourcePath = "locales/en.json";
    const source = { greeting: "Hello", farewell: "Goodbye" };
    await uploadSourceFile(secret, project.projectId, sourcePath, JSON.stringify(source));
    await waitForStrings(secret, project.projectId, sourcePath, 2);
    const translations = { greeting: { text: "Bonjour", status: "approved" as const } };
    await seedTranslations(project, "fr-FR", translations);
    const filesBefore = await readSourceFiles(project.projectId);
    expect(filesBefore).toHaveLength(1);
    const filePath = `/v1/projects/${project.projectId}/source-files/${filesBefore[0]!.id}`;

    // Made for each call: a form can be sent only once.
    const uploadForm = () => {
      const form = new FormData();
      form.set("projectId", project.projectId);
      form.set("sourcePath", sourcePath);
      form.set("deleteMissingKeys", "true");
      form.set("file", new Blob(["{}"], { type: "application/json" }), "en.json");
      return form;
    };
    for (const role of ["translator", "reviewer"] as const) {
      const { identity } = await signInMember(page, admin, role);
      // The key gets files:write, and its owner is on the project's team.
      const { secret: memberSecret } = await createApiKey(page, identity);
      expect((await publicApiRequest(memberSecret, filePath)).status, role).toBe(200);

      const refused = {
        upload: await publicApiRequest(memberSecret, "/v1/files", {
          method: "POST",
          body: uploadForm(),
        }),
        // Released CLIs and plugins still upload through the web app's address.
        "older upload": await fetch(e2eUrl("/api/v1/files"), {
          method: "POST",
          headers: { "x-api-key": memberSecret },
          body: uploadForm(),
        }),
        move: await publicApiRequest(memberSecret, filePath, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ sourcePath: "locales/moved.json" }),
        }),
        delete: await publicApiRequest(memberSecret, filePath, { method: "DELETE" }),
      };
      for (const [action, response] of Object.entries(refused)) {
        expect(response.status, `${role} ${action}`).toBe(403);
        expect(await response.json(), `${role} ${action}`).toMatchObject({ error: "forbidden" });
      }
    }

    expect(await readSourceFiles(project.projectId)).toEqual(filesBefore);
    expect(await readTranslations(project.projectId, "fr-FR")).toEqual(translations);

    // A developer may change source files.
    const { identity: developer } = await signInMember(page, admin, "developer");
    const { secret: developerSecret } = await createApiKey(page, developer);
    expect((await publicApiRequest(developerSecret, filePath, { method: "DELETE" })).status).toBe(
      204,
    );
    expect(await readSourceFiles(project.projectId)).toEqual([]);
  }, 300_000);

  // @journey dev.file
  it("imports an uploaded file, returns the same bytes, and shows a saved translation in the editor", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const project = await provisionNativeProjectFixture(identity, "API upload E2E");
    const { secret } = await createApiKey(page, identity);

    const suffix = randomUUID().slice(0, 8);
    const sourcePath = `locales/api-${suffix}.json`;
    const source = { welcome: `Welcome back ${suffix}`, signOut: `Sign out ${suffix}` };
    const content = `${JSON.stringify(source, null, 2)}\n`;
    const file = await uploadSourceFile(secret, project.projectId, sourcePath, content);
    expect(file.byteSize).toBe(Buffer.byteLength(content));

    const strings = await waitForStrings(secret, project.projectId, sourcePath, 2);
    expect(Object.fromEntries(strings.map((item) => [item.key, item.sourceText]))).toEqual(source);

    const download = await publicApiRequest(secret, `/v1/files/${file.id}/download`);
    expect(download.status).toBe(200);
    expect(await download.text()).toBe(content);

    const translation = `Bon retour ${suffix}`;
    const welcome = strings.find((item) => item.key === "welcome")!;
    const translationPath = `/v1/projects/${project.projectId}/strings/${welcome.id}/translations/fr-FR`;
    await publicApiJson(secret, translationPath, 200, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text: translation, status: "needs_review" }),
    });

    const query = new URLSearchParams({ sourcePath, locale: "fr-FR" });
    await page.goto(
      e2eUrl(
        organizationPath(
          identity.organizationSlug,
          `/projects/${project.projectId}/files/content-editor?${query}`,
        ),
      ),
      { waitUntil: "domcontentloaded", timeout: 60_000 },
    );
    const row = page.locator("[data-segment-row]").filter({ hasText: source.welcome });
    await row.getByText(translation).first().waitFor({ state: "visible", timeout: 30_000 });
  }, 300_000);

  // @journey term.import
  it("imports a glossary file through the worker", async () => {
    const page = getE2ePage();
    await page.context().clearCookies();
    const identity = await loginAsAdmin(page);
    const { secret } = await createApiKey(page, identity);
    const [organization] = await db
      .select({ id: schema.organizations.id })
      .from(schema.organizations)
      .where(eq(schema.organizations.slug, identity.organizationSlug));
    const [glossary] = await db
      .insert(schema.glossaries)
      .values({
        organizationId: organization!.id,
        name: `API glossary ${randomUUID().slice(0, 8)}`,
        sourceLocale: "en-US",
        localeCoverage: ["fr-FR"],
      })
      .returning({ id: schema.glossaries.id });
    const glossaryPath = `/v1/glossaries/${glossary!.id}`;

    const form = new FormData();
    const csv = [
      "conceptId,locale,term",
      "baggage,en-US,baggage allowance",
      "baggage,fr-FR,franchise bagages",
    ].join("\n");
    form.set("file", new Blob([csv], { type: "text/csv" }), "terms.csv");
    const queued = await publicApiJson<{ import: { id: string } }>(
      secret,
      `${glossaryPath}/import`,
      202,
      { method: "POST", body: form },
    );

    await vi.waitFor(async () => {
      const report = await publicApiJson<{ import: { status: string } }>(
        secret,
        `${glossaryPath}/import-reports/${queued.import.id}`,
      );
      // Shows the whole report, with its error, when the import does not complete.
      expect(report.import).toMatchObject({ status: "completed", counts: { terms: 2 } });
    }, BACKGROUND_WORK);

    const { terms } = await publicApiJson<{ terms: Array<{ locale: string; term: string }> }>(
      secret,
      `${glossaryPath}/terms`,
    );
    expect(terms.map(({ locale, term }) => `${locale}: ${term}`).sort()).toEqual([
      "en-US: baggage allowance",
      "fr-FR: franchise bagages",
    ]);
  }, 240_000);
});
