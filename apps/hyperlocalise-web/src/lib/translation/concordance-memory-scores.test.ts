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
import "dotenv/config";
import { afterEach, beforeAll, describe, expect, it } from "vite-plus/test";

import { createProjectTestFixture } from "@/api/routes/project/project.fixture";
import { db, schema } from "@/lib/database/client";
import { loadTranslationMemoryMatchesForContext } from "@/lib/translation/concordance";
import { loadContentEditorSegmentConcordance } from "@/lib/translation/content-editor-core";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

const projectFixture = createProjectTestFixture();

beforeAll(async () => {
  await db.$client.query("select 1");
});

afterEach(async () => {
  await projectFixture.cleanup();
});

const VERB = { segmentKey: "dialog.close", context: "Button that closes the dialog" };
const ADJECTIVE = { segmentKey: "distance.close", context: "Adjective: near" };

/** A project with one memory holding "US", "us" and the homograph "Close" in two contexts. */
async function createProjectWithMemory(matchPenalty = 0) {
  const { organization, project, user } = await projectFixture.createStoredProjectFixture();
  const [memory] = await db
    .insert(schema.memories)
    .values({ organizationId: organization.id, createdByUserId: user.id, name: "Editor TM" })
    .returning();
  await db.insert(schema.projectMemories).values({
    organizationId: organization.id,
    projectId: project.id,
    memoryId: memory!.id,
    matchPenalty,
  });
  const units: Array<{
    sourceText: string;
    targetText: string;
    metadata?: Record<string, string>;
  }> = [
    { sourceText: "US", targetText: "États-Unis" },
    { sourceText: "us", targetText: "nous" },
    { sourceText: "Close", targetText: "Fermer", metadata: VERB },
    { sourceText: "Close", targetText: "Proche", metadata: ADJECTIVE },
    { sourceText: "Save your changes", targetText: "Enregistrez vos modifications" },
    { sourceText: "Save all your changes", targetText: "Enregistrez toutes vos modifications" },
  ];
  await db.insert(schema.memoryEntries).values(
    units.map((unit) => ({
      memoryId: memory!.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: unit.sourceText,
      normalizedSourceText: normalizeTranslationMemorySourceText(unit.sourceText),
      targetText: unit.targetText,
      reviewStatus: "approved",
      // A stored hint the editor must not show as the match score.
      matchScore: 100,
      metadata: unit.metadata ?? {},
    })),
  );
  return { organization, project };
}

describe("content editor memory match scores", () => {
  it("keeps 'US' and 'us' apart and shows only the identical source as 100%", async () => {
    const { organization, project } = await createProjectWithMemory();

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "US",
    });

    expect(
      concordance.translationMemoryMatches.map((match) => [match.targetText, match.matchPercent]),
    ).toEqual([["États-Unis", 100]]);
    expect(concordance.translationMemoryMatches[0]?.matchKind).toBe("exact");
  });

  it("scores a homograph's own context 101% and its other sense 100%", async () => {
    const { organization, project } = await createProjectWithMemory();

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Close",
      sourceContext: VERB,
    });

    expect(
      concordance.translationMemoryMatches.map((match) => [
        match.targetText,
        match.matchPercent,
        match.matchKind,
      ]),
    ).toEqual([
      ["Fermer", 101, "context"],
      ["Proche", 100, "exact"],
    ]);
  });

  it("lists fuzzy matches after an exact one", async () => {
    const { organization, project } = await createProjectWithMemory();

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Save your changes",
    });
    const [exact, ...rest] = concordance.translationMemoryMatches;
    expect(exact).toMatchObject({ targetText: "Enregistrez vos modifications", matchPercent: 100 });
    expect(rest.map((match) => match.targetText)).toContain("Enregistrez toutes vos modifications");
    expect(rest.every((match) => match.matchKind === "fuzzy" && match.matchPercent > 0)).toBe(true);
  });

  it("computes a fuzzy match's score from the sources, not the stored score", async () => {
    const { organization, project } = await createProjectWithMemory();

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Save changes",
    });

    const match = concordance.translationMemoryMatches.find(
      (candidate) => candidate.sourceText === "Save your changes",
    );
    expect(match?.matchPercent).toBe(70);
    expect(match?.matchKind).toBe("fuzzy");
  });

  it("takes the memory's match penalty off, so no match is exact or in context", async () => {
    const { organization, project } = await createProjectWithMemory(10);

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Close",
      sourceContext: VERB,
    });

    expect(
      concordance.translationMemoryMatches.map((match) => [match.matchPercent, match.matchKind]),
    ).toEqual([
      [90, "fuzzy"],
      [90, "fuzzy"],
    ]);
  });
});

describe("content editor memory matches pending review", () => {
  /** A memory with an approved and a pending translation of "Pay", and a rejected one. */
  async function createProjectWithReviewStatuses() {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, createdByUserId: user.id, name: "Imported TM" })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory!.id,
    });
    const units = [
      { sourceText: "Pay", targetText: "Payer", reviewStatus: "pending" as const, context: "" },
      {
        sourceText: "Pay",
        targetText: "Régler",
        reviewStatus: "approved" as const,
        context: "checkout",
      },
      {
        sourceText: "Pay",
        targetText: "Salaire",
        reviewStatus: "rejected" as const,
        context: "hr",
      },
    ];
    await db.insert(schema.memoryEntries).values(
      units.map((unit) => ({
        memoryId: memory!.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText: unit.sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(unit.sourceText),
        targetText: unit.targetText,
        reviewStatus: unit.reviewStatus,
        metadata: unit.context ? { context: unit.context } : {},
      })),
    );
    return { organization, project };
  }

  it("shows pending entries flagged needsReview after approved ones, and never rejected ones", async () => {
    const { organization, project } = await createProjectWithReviewStatuses();

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Pay",
    });

    expect(
      concordance.translationMemoryMatches.map((match) => [
        match.targetText,
        match.needsReview ?? false,
      ]),
    ).toEqual([
      ["Régler", false],
      ["Payer", true],
    ]);
  });

  it("keeps pending entries out of matches for AI translation context", async () => {
    const { organization, project } = await createProjectWithReviewStatuses();

    const matches = await loadTranslationMemoryMatchesForContext({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocales: ["fr-FR"],
      sourceText: "Pay",
    });

    expect(matches.map((match) => match.targetText)).toEqual(["Régler"]);
  });
});
