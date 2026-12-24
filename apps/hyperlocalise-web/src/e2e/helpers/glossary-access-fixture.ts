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
import { and, asc, eq } from "drizzle-orm";
import type { BrowserContext, Page, Request, Route } from "playwright";

import { db, schema } from "@/lib/database/client";

import { E2E_BASE_URL } from "../constants";
import { getE2ePage, loginAsIdentity } from "../fixtures/browser";
import { newE2eContext } from "../fixtures/context";
import type { EmulatorIdentity } from "./emulator-identity";

/** The go-svc address and bearer token a signed-in page calls go-svc with. */
export type GoSvcAuth = {
  origin: string;
  headers: { authorization: string };
};

/**
 * Runs `open` and keeps the go-svc address and bearer token of the first GET whose path matches,
 * for direct calls as the signed-in person. Node's fetch sends no cookies, so a call is exactly
 * what the app's own client sends.
 */
export async function captureGoSvcAuth(
  page: Page,
  path: RegExp,
  open: () => Promise<unknown>,
): Promise<GoSvcAuth> {
  // The app's own pages can end in the same path, such as /glossaries/{id}: only go-svc counts.
  const appOrigin = new URL(E2E_BASE_URL).origin;
  const [request] = await Promise.all([
    page.waitForRequest(
      (r: Request) => {
        const url = new URL(r.url());
        return r.method() === "GET" && url.origin !== appOrigin && path.test(url.pathname);
      },
      { timeout: 60_000 },
    ),
    open(),
  ]);
  const authorization = await request.headerValue("authorization");
  if (!authorization) {
    throw new Error(`The app called ${request.url()} without a bearer token`);
  }
  return { origin: new URL(request.url()).origin, headers: { authorization } };
}

/** A go-svc URL under `/v1/orgs/{slug}`, as the app's client builds it. */
export function goSvcOrgUrl(auth: GoSvcAuth, organizationSlug: string, ...segments: string[]) {
  return `${auth.origin}/v1/orgs/${encodeURIComponent(organizationSlug)}/${segments
    .map((segment) => encodeURIComponent(segment))
    .join("/")}`;
}

/** Sends a request to go-svc as the person, and returns the status and the raw body. */
export async function callGoSvc(
  auth: GoSvcAuth,
  method: "GET" | "POST" | "PATCH" | "DELETE",
  url: string,
  body?: unknown,
) {
  const response = await fetch(url, {
    method,
    headers: {
      ...auth.headers,
      ...(body === undefined ? {} : { "content-type": "application/json" }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, text: await response.text() };
}

/**
 * The glossary terms the editor's guidance finds for a string of a project, by source term. This
 * is the concordance the editor loads for the selected string, so it holds exactly the terms of
 * the glossaries attached to that project.
 */
export async function readGlossaryGuidance(
  auth: GoSvcAuth,
  project: { organizationSlug: string; projectId: string },
  input: { sourceLocale: string; targetLocale: string; sourceText: string },
) {
  const response = await callGoSvc(
    auth,
    "POST",
    goSvcOrgUrl(
      auth,
      project.organizationSlug,
      "projects",
      project.projectId,
      "files",
      "detail",
      "cat",
      "concordance",
    ),
    input,
  );
  if (response.status !== 200) {
    throw new Error(`Concordance failed with ${response.status}: ${response.text}`);
  }
  const body = JSON.parse(response.text) as {
    concordance: { glossaryTerms: Array<{ source: string; target: string }> };
  };
  return body.concordance.glossaryTerms.map((term) => `${term.source} → ${term.target}`).sort();
}

/** Adds an approved concept to a glossary, with its terms as `locale: term`. */
export async function addConcept(glossaryId: string, terms: Record<string, string>) {
  const primaryTerm = Object.values(terms)[0]!;
  const [concept] = await db
    .insert(schema.glossaryConcepts)
    .values({ glossaryId, primaryTerm })
    .returning({ id: schema.glossaryConcepts.id });
  await db.insert(schema.glossaryTerms).values(
    Object.entries(terms).map(([locale, term]) => ({
      glossaryId,
      conceptId: concept!.id,
      locale,
      term,
      sourceTerm: term,
      targetTerm: term,
      reviewStatus: "approved",
    })),
  );
  return concept!.id;
}

/** A concept's id and the id of its term in each locale. */
export async function readConceptTermIds(glossaryId: string) {
  const rows = await db
    .select({
      conceptId: schema.glossaryTerms.conceptId,
      termId: schema.glossaryTerms.id,
      locale: schema.glossaryTerms.locale,
    })
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.glossaryId, glossaryId))
    .orderBy(asc(schema.glossaryTerms.createdAt));
  const conceptId = rows[0]?.conceptId;
  if (!conceptId) {
    throw new Error(`Glossary ${glossaryId} has no terms`);
  }
  return {
    conceptId,
    termIds: Object.fromEntries(rows.map((row) => [row.locale ?? "", row.termId])),
  };
}

/** A glossary of a workspace, by name. */
export async function findGlossaryByName(organizationId: string, name: string) {
  const [glossary] = await db
    .select({ id: schema.glossaries.id, name: schema.glossaries.name })
    .from(schema.glossaries)
    .where(
      and(eq(schema.glossaries.organizationId, organizationId), eq(schema.glossaries.name, name)),
    );
  return glossary;
}

/** A glossary's name, or `undefined` when it is gone. */
export async function readGlossaryName(glossaryId: string) {
  const [glossary] = await db
    .select({ name: schema.glossaries.name })
    .from(schema.glossaries)
    .where(eq(schema.glossaries.id, glossaryId));
  return glossary?.name;
}

/** Attaches a glossary to a project, as Assign project does. */
export async function attachGlossary(
  project: { organizationId: string; projectId: string },
  glossaryId: string,
) {
  await db.insert(schema.projectGlossaries).values({
    organizationId: project.organizationId,
    projectId: project.projectId,
    glossaryId,
  });
}

/** The projects a glossary is attached to, one entry per stored link, sorted. */
export async function readGlossaryProjectIds(glossaryId: string) {
  const rows = await db
    .select({ projectId: schema.projectGlossaries.projectId })
    .from(schema.projectGlossaries)
    .where(eq(schema.projectGlossaries.glossaryId, glossaryId));
  return rows.map((row) => row.projectId).sort();
}

/** How many import and export runs a glossary has. */
export async function countGlossaryRuns(glossaryId: string) {
  const rows = await db
    .select({ id: schema.glossaryImportRuns.id })
    .from(schema.glossaryImportRuns)
    .where(eq(schema.glossaryImportRuns.glossaryId, glossaryId));
  return rows.length;
}

/**
 * Adds a completed Replace all import with a backup and one diagnostic, as the interchange worker
 * leaves it. The backup object is not stored: only a caller who may read it would reach it.
 */
export async function seedCompletedImport(
  glossary: { organizationId: string; glossaryId: string },
  input: { sourceFilename: string; diagnostic: string },
) {
  const [run] = await db
    .insert(schema.glossaryImportRuns)
    .values({
      organizationId: glossary.organizationId,
      glossaryId: glossary.glossaryId,
      operation: "import",
      format: "tbx",
      mode: "replace",
      status: "completed",
      sourceFilename: input.sourceFilename,
      backupObjectLocation: "s3://e2e-glossary-interchange",
      backupObjectKey: `e2e/backups/${glossary.glossaryId}.tbx`,
      completedAt: new Date(),
    })
    .returning({ id: schema.glossaryImportRuns.id });
  await db.insert(schema.glossaryImportReportEntries).values({
    runId: run!.id,
    severity: "warning",
    code: "e2e_private_diagnostic",
    message: input.diagnostic,
  });
  return run!.id;
}

/** Adds a completed export with a result file, as the interchange worker leaves it. */
export async function seedCompletedExport(
  glossary: { organizationId: string; glossaryId: string },
  resultFilename: string,
) {
  const [run] = await db
    .insert(schema.glossaryImportRuns)
    .values({
      organizationId: glossary.organizationId,
      glossaryId: glossary.glossaryId,
      operation: "export",
      format: "csv",
      mode: "export",
      status: "completed",
      resultObjectLocation: "s3://e2e-glossary-interchange",
      resultObjectKey: `e2e/exports/${glossary.glossaryId}.csv`,
      resultFilename,
      resultContentType: "text/csv",
      completedAt: new Date(),
    })
    .returning({ id: schema.glossaryImportRuns.id });
  return run!.id;
}

/**
 * Answers the next go-svc request with this method and path with a 500 and this message, as a
 * failing go-svc would, and lets every other request through. Returns a function that stops it.
 */
export async function failNextGoSvcRequest(
  page: Page,
  method: "POST" | "PUT" | "PATCH" | "DELETE",
  path: string,
  message: string,
) {
  let failed = false;
  const matches = (url: URL) => url.pathname === path;
  const handler = async (route: Route) => {
    const request = route.request();
    if (failed || request.method() !== method) {
      await route.fallback();
      return;
    }
    failed = true;
    const origin = (await request.headerValue("origin")) ?? "*";
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      headers: { "access-control-allow-origin": origin },
      body: JSON.stringify({ error: "internal_error", message }),
    });
  };
  await page.route(matches, handler);
  return {
    wasFailed: () => failed,
    stop: () => page.unroute(matches, handler),
  };
}

/** A new browser context signed in as this person, apart from the suite's shared page. */
export async function signInSeparately(identity: EmulatorIdentity): Promise<{
  context: BrowserContext;
  page: Page;
}> {
  const browser = getE2ePage().context().browser();
  if (!browser) {
    throw new Error("The E2E page has no browser");
  }
  const context = await newE2eContext(browser);
  const page = await context.newPage();
  await loginAsIdentity(page, identity);
  return { context, page };
}
