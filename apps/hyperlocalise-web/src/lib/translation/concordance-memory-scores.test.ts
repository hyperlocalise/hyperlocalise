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
import { eq } from "drizzle-orm";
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
  it("lists the memory that is first in the project's order first on an equal score", async () => {
    const { organization, project } = await createProjectWithMemory();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, name: "Second TM" })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory!.id,
      priority: 1,
    });
    await db.insert(schema.memoryEntries).values({
      memoryId: memory!.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "US",
      normalizedSourceText: normalizeTranslationMemorySourceText("US"),
      targetText: "USA",
      reviewStatus: "approved",
      matchScore: 100,
    });
    const targets = async () => {
      const concordance = await loadContentEditorSegmentConcordance({
        organizationId: organization.id,
        projectId: project.id,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText: "US",
      });
      return concordance.translationMemoryMatches.map((match) => match.targetText);
    };

    expect(await targets()).toEqual(["États-Unis", "USA"]);
    await db
      .update(schema.projectMemories)
      .set({ priority: -1 })
      .where(eq(schema.projectMemories.memoryId, memory!.id));
    expect(await targets()).toEqual(["USA", "États-Unis"]);
  });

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

  it("puts the string's own tags into a match, keeps its score, and names what the memory has", async () => {
    const { organization, project } = await createProjectWithMemory();

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "<b>Save your changes</b>",
    });

    const match = concordance.translationMemoryMatches.find(
      (candidate) => candidate.sourceText === "Save your changes",
    );
    expect(match).toMatchObject({
      targetText: "<b>Enregistrez vos modifications</b>",
      originalTargetText: "Enregistrez vos modifications",
    });
    expect(match!.matchPercent).toBeLessThan(100);
    const other = concordance.translationMemoryMatches.find(
      (candidate) => candidate.sourceText === "Save all your changes",
    );
    expect(other).not.toHaveProperty("originalTargetText");
  });

  it("finds an entry with other numbers among many with the same words", async () => {
    const { organization, project } = await createProjectWithMemory();
    const [entry] = await db
      .select({ memoryId: schema.projectMemories.memoryId })
      .from(schema.projectMemories)
      .where(eq(schema.projectMemories.projectId, project.id));
    const texts = [
      ["Order 1027 shipped", "Commande 1027 expédiée"],
      ...Array.from({ length: 30 }, (_, index) => [
        `Order shipped, order shipped and order shipped to the wrong address ${index}`,
        `Commande ${index}`,
      ]),
    ];
    await db.insert(schema.memoryEntries).values(
      texts.map(([sourceText, targetText]) => ({
        memoryId: entry!.memoryId,
        sourceLocale: "en-US",
        targetLocale: "fr-FR",
        sourceText: sourceText!,
        normalizedSourceText: normalizeTranslationMemorySourceText(sourceText!),
        targetText: targetText!,
        reviewStatus: "approved" as const,
      })),
    );

    const concordance = await loadContentEditorSegmentConcordance({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText: "Order 5512 shipped",
    });
    expect(concordance.translationMemoryMatches[0]).toMatchObject({
      sourceText: "Order 1027 shipped",
      targetText: "Commande 5512 expédiée",
      originalTargetText: "Commande 1027 expédiée",
    });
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
      concordance.translationMemoryMatches.map((match) => [
        match.matchPercent,
        match.matchKind,
        match.matchPenalty,
      ]),
    ).toEqual([
      [90, "fuzzy", 10],
      [90, "fuzzy", 10],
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

describe("content editor memory suggestion settings", () => {
  /** A project whose memory has an approved fr-FR "Pay" and a draft fr-CA "Send". */
  async function createProjectWithSettings(settings: Partial<typeof schema.memories.$inferInsert>) {
    const { organization, project } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({ organizationId: organization.id, name: "Settings TM", ...settings })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory!.id,
    });
    await db.insert(schema.memoryEntries).values(
      [
        { targetLocale: "fr-FR", sourceText: "Pay", targetText: "Payer", pending: false },
        { targetLocale: "fr-FR", sourceText: "Send", targetText: "Envoyer", pending: false },
        { targetLocale: "fr-CA", sourceText: "Send", targetText: "Expédier", pending: true },
      ].map(({ pending, ...entry }) => ({
        ...entry,
        memoryId: memory!.id,
        sourceLocale: "en-US",
        normalizedSourceText: normalizeTranslationMemorySourceText(entry.sourceText),
        reviewStatus: pending ? ("pending" as const) : ("approved" as const),
      })),
    );
    return async (sourceText: string, canReadFallbackLocale = (_locale: string) => true) => {
      const { translationMemoryMatches } = await loadContentEditorSegmentConcordance({
        organizationId: organization.id,
        projectId: project.id,
        sourceLocale: "en-US",
        targetLocale: "fr-CA",
        sourceText,
        canReadFallbackLocale,
      });
      return translationMemoryMatches.map((match) => [
        match.targetText,
        match.matchPercent,
        match.matchLocale,
      ]);
    };
  }

  const fallback = { locales: ["fr-BE", "fr-CA"], fallbackLocale: "fr-FR", enabled: true };

  it("borrows from the fallback language only when the string has no match", async () => {
    const matches = await createProjectWithSettings({ localeFallbacks: [fallback] });
    expect(await matches("Pay")).toEqual([["Payer", 100, "fr-FR"]]);
    expect(await matches("Send")).toEqual([["Expédier", 100, undefined]]);
    expect(await matches("Pay", () => false)).toEqual([]);
  });

  it("borrows nothing without a rule that is on", async () => {
    const none = await createProjectWithSettings({});
    expect(await none("Pay")).toEqual([]);
    const off = await createProjectWithSettings({
      localeFallbacks: [{ ...fallback, enabled: false }],
    });
    expect(await off("Pay")).toEqual([]);
  });

  it("lowers drafts, and hides what scores under the minimum", async () => {
    const lowered = await createProjectWithSettings({ draftPenalty: 10, suggestionMinScore: 90 });
    expect(await lowered("Send")).toEqual([["Expédier", 90, undefined]]);
    const hidden = await createProjectWithSettings({ draftPenalty: 10, suggestionMinScore: 91 });
    expect(await hidden("Send")).toEqual([]);
  });
});
