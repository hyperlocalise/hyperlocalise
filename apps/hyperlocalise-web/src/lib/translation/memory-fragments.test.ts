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
import { loadContentEditorSegmentConcordance } from "@/lib/translation/content-editor-core";
import { findMemoryFragments, stringParts } from "@/lib/translation/memory-fragments";
import { normalizeTranslationMemorySourceText } from "@/lib/translation/normalizeTranslationMemorySourceText";

describe("stringParts", () => {
  const texts = (text: string, locale = "en-US") =>
    stringParts(text, locale).map((part) => part.text);

  it("lists runs of two words or more, without the whole string", () => {
    expect(texts("Save your changes")).toEqual(["Save your", "your changes"]);
    expect(texts("Save")).toEqual([]);
    expect(texts("")).toEqual([]);
  });

  it("also ends a part with the punctuation after it", () => {
    expect(texts("Payment failed. Try again!")).toEqual(
      expect.arrayContaining(["Payment failed", "Payment failed.", "Try again", "Try again!"]),
    );
  });

  it("finds words in languages written without spaces", () => {
    expect(texts("変更を保存しますか", "ja-JP")).toContain("変更を");
  });

  it("stays small for a very long string, and accepts an unknown language code", () => {
    expect(stringParts("word ".repeat(5000), "en-US").length).toBeLessThan(10_000);
    expect(texts("Save your changes", "not a locale")).toContain("Save your");
  });
});

describe("findMemoryFragments", () => {
  const projectFixture = createProjectTestFixture();

  beforeAll(async () => {
    await db.$client.query("select 1");
  });

  afterEach(async () => {
    await projectFixture.cleanup();
  });

  type Entry = {
    sourceText: string;
    targetText: string;
    targetLocale?: string;
    reviewStatus?: "approved" | "pending" | "rejected";
    context?: string;
  };

  async function projectWithMemory(
    entries: Entry[],
    memoryValues: Partial<typeof schema.memories.$inferInsert> = {},
  ) {
    const { organization, project, user } = await projectFixture.createStoredProjectFixture();
    const [memory] = await db
      .insert(schema.memories)
      .values({
        organizationId: organization.id,
        createdByUserId: user.id,
        name: "Product TM",
        ...memoryValues,
      })
      .returning();
    await db.insert(schema.projectMemories).values({
      organizationId: organization.id,
      projectId: project.id,
      memoryId: memory!.id,
    });
    await db.insert(schema.memoryEntries).values(
      entries.map((entry) => ({
        memoryId: memory!.id,
        sourceLocale: "en-US",
        targetLocale: entry.targetLocale ?? "fr-FR",
        sourceText: entry.sourceText,
        normalizedSourceText: normalizeTranslationMemorySourceText(entry.sourceText),
        targetText: entry.targetText,
        reviewStatus: entry.reviewStatus ?? ("approved" as const),
        metadata: entry.context ? { context: entry.context } : {},
      })),
    );
    const string = (sourceText: string) => ({
      organizationId: organization.id,
      projectId: project.id,
      sourceLocale: "en-US",
      targetLocale: "fr-FR",
      sourceText,
    });
    return {
      string,
      find: async (sourceText: string) =>
        (await findMemoryFragments(string(sourceText))).map((fragment) => fragment.targetText),
    };
  }

  it("takes the longest parts that do not overlap, in the order of the string", async () => {
    const { find } = await projectWithMemory([
      { sourceText: "review the invoice", targetText: "vérifiez la facture" },
      { sourceText: "the invoice", targetText: "la facture" },
      { sourceText: "Payment failed.", targetText: "Le paiement a échoué." },
      { sourceText: "Payment", targetText: "Paiement" },
      { sourceText: "voice", targetText: "voix" },
    ]);
    expect(await find("Payment failed. Please review the invoice and pay again.")).toEqual([
      "Le paiement a échoué.",
      "vérifiez la facture",
    ]);
  });

  it("accepts another case in the first letter only", async () => {
    const { find } = await projectWithMemory([
      { sourceText: "Terms of use", targetText: "Conditions d’utilisation" },
      { sourceText: "PRIVACY policy", targetText: "Politique" },
    ]);
    expect(await find("Read the terms of use and the privacy policy")).toEqual([
      "Conditions d’utilisation",
    ]);
  });

  it("prefers an approved entry, flags a pending one and leaves out rejected ones", async () => {
    const { string } = await projectWithMemory([
      { sourceText: "due date", targetText: "échéance (à revoir)", reviewStatus: "pending" },
      { sourceText: "due date", targetText: "date d’échéance", context: "invoice" },
      { sourceText: "late fee", targetText: "frais de retard", reviewStatus: "pending" },
      { sourceText: "a warning", targetText: "un avis", reviewStatus: "rejected" },
      { sourceText: "a warning", targetText: "eine Warnung", targetLocale: "de-DE" },
    ]);
    expect(
      await findMemoryFragments(string("After the due date you get a warning and a late fee")),
    ).toEqual([
      expect.objectContaining({
        targetText: "date d’échéance",
        needsReview: false,
        memoryName: "Product TM",
      }),
      expect.objectContaining({ targetText: "frais de retard", needsReview: true }),
    ]);
  });

  it("leaves out memories that are archived", async () => {
    const { find } = await projectWithMemory(
      [{ sourceText: "the invoice", targetText: "la facture" }],
      { status: "archived" },
    );
    expect(await find("Pay the invoice now")).toEqual([]);
  });

  it("reaches the editor, except beside an exact match", async () => {
    const { string } = await projectWithMemory([
      { sourceText: "the invoice", targetText: "la facture" },
      { sourceText: "Pay the invoice today", targetText: "Payez la facture aujourd’hui" },
    ]);
    const other = await loadContentEditorSegmentConcordance(
      string("We sent the invoice to your accountant last week"),
    );
    expect(other.translationMemoryFragments).toEqual([
      expect.objectContaining({ targetText: "la facture", contextLabel: "Product TM" }),
    ]);
    const exact = await loadContentEditorSegmentConcordance(string("Pay the invoice today"));
    expect(exact.translationMemoryMatches[0]?.matchPercent).toBe(100);
    expect(exact.translationMemoryFragments ?? []).toEqual([]);
  });
});
