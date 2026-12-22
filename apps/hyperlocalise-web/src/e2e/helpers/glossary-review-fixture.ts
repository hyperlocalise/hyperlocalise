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
 * What glossaries offer translators and AI, and what is stored about reviews and priorities.
 */
import { and, asc, eq } from "drizzle-orm";
import { expect, vi } from "vite-plus/test";

import { db, schema } from "@/lib/database/client";

import type { NativeProjectFixture } from "./issue-sheet-fixture";
import type { Teammate } from "./job-template-fixture";
import { requestAs } from "./person-task-fixture";
import { BACKGROUND_WORK, publicApiJson } from "./public-api";

const SOURCE = "en-US";
const FRENCH = "fr-FR";

type Person = Pick<Teammate, "identity">;

/** The go-svc path of a glossary, for `requestAs`. */
export function glossaryApi(glossaryId: string, suffix = "") {
  return `/glossaries/${glossaryId}${suffix}`;
}

/** The French terms go-svc finds for a text of the project, as `source → target`, sorted. */
export async function offeredTerms(
  person: Person,
  project: NativeProjectFixture,
  sourceText: string,
) {
  const { status, body } = await requestAs(
    person,
    "POST",
    `/projects/${project.projectId}/files/detail/cat/concordance`,
    { sourceLocale: SOURCE, targetLocale: FRENCH, sourceText },
  );
  expect(status, JSON.stringify(body)).toBe(200);
  const { glossaryTerms } = body.concordance as {
    glossaryTerms: { source: string; target: string }[];
  };
  return glossaryTerms.map(({ source, target }) => `${source} → ${target}`).sort();
}

/**
 * Translates a text into French with an AI job, and returns the glossary terms the job gave the
 * model, as `source → target`, sorted. The model is a mock whose answer does not depend on them,
 * so this reads the context the job stored for its prompt.
 */
export async function termsSentToAi(
  apiKey: string,
  project: NativeProjectFixture,
  sourceText: string,
) {
  const { job } = await publicApiJson<{ job: { id: string } }>(apiKey, "/v1/jobs", 201, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      type: "string",
      projectId: project.projectId,
      stringInput: { sourceText, sourceLocale: SOURCE, targetLocales: [FRENCH] },
    }),
  });
  const finished = await vi.waitFor(async () => {
    const result = await publicApiJson<{ job: { status: string; lastError: string | null } }>(
      apiKey,
      `/v1/jobs/${job.id}/status`,
    );
    expect(["queued", "running"]).not.toContain(result.job.status);
    return result.job;
  }, BACKGROUND_WORK);
  expect(finished).toMatchObject({ status: "succeeded", lastError: null });

  const [row] = await db
    .select({ contextSnapshot: schema.jobs.contextSnapshot })
    .from(schema.jobs)
    .where(eq(schema.jobs.id, job.id));
  const snapshot = row?.contextSnapshot as {
    glossaryTerms: { sourceTerm: string; targetTerm: string }[];
  } | null;
  if (!snapshot) {
    throw new Error(`Job ${job.id} stored no context`);
  }
  return snapshot.glossaryTerms
    .map(({ sourceTerm, targetTerm }) => `${sourceTerm} → ${targetTerm}`)
    .sort();
}

/** The review of a concept and of each of its terms, by term text. Archived rows count. */
export async function readReview(conceptId: string) {
  const [concept] = await db
    .select({
      status: schema.glossaryConcepts.reviewStatus,
      archivedAt: schema.glossaryConcepts.archivedAt,
    })
    .from(schema.glossaryConcepts)
    .where(eq(schema.glossaryConcepts.id, conceptId));
  const terms = await db
    .select({
      term: schema.glossaryTerms.term,
      status: schema.glossaryTerms.reviewStatus,
      reviewedBy: schema.glossaryTerms.reviewedByUserId,
      reason: schema.glossaryTerms.reviewReason,
      archivedAt: schema.glossaryTerms.archivedAt,
    })
    .from(schema.glossaryTerms)
    .where(eq(schema.glossaryTerms.conceptId, conceptId));
  return {
    concept: concept ? { status: concept.status, archived: concept.archivedAt !== null } : null,
    terms: Object.fromEntries(
      terms.map(({ term, archivedAt, ...review }) => [
        term ?? "",
        { ...review, archived: archivedAt !== null },
      ]),
    ),
  };
}

/** The ids of a project's glossaries, the one that wins first. */
export async function readGlossaryOrder(projectId: string) {
  const rows = await db
    .select({ glossaryId: schema.projectGlossaries.glossaryId })
    .from(schema.projectGlossaries)
    .where(eq(schema.projectGlossaries.projectId, projectId))
    .orderBy(asc(schema.projectGlossaries.priority), asc(schema.projectGlossaries.createdAt));
  return rows.map(({ glossaryId }) => glossaryId);
}

/** Gives a project's glossaries this order, the one that wins first. */
export async function seedGlossaryOrder(projectId: string, glossaryIds: readonly string[]) {
  for (const [priority, glossaryId] of glossaryIds.entries()) {
    await db
      .update(schema.projectGlossaries)
      .set({ priority })
      .where(
        and(
          eq(schema.projectGlossaries.projectId, projectId),
          eq(schema.projectGlossaries.glossaryId, glossaryId),
        ),
      );
  }
}

/** The settings of a glossary, as stored. */
export async function readGlossarySettings(glossaryId: string) {
  const [settings] = await db
    .select({
      defaultCaseSensitive: schema.glossaries.defaultCaseSensitive,
      defaultIncludeWordForms: schema.glossaries.defaultIncludeWordForms,
      requiredLocales: schema.glossaries.requiredLocales,
      allowProposals: schema.glossaries.allowProposals,
    })
    .from(schema.glossaries)
    .where(eq(schema.glossaries.id, glossaryId));
  return settings;
}
