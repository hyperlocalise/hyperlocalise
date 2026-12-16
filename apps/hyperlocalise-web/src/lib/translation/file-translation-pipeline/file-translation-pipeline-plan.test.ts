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
import { describe, expect, it } from "vite-plus/test";

import {
  capFeedback,
  FILE_TRANSLATION_PIPELINE_MAX_FEEDBACK_LINES,
  fileTranslationChunkContext,
  fileTranslationPipelineProgressStep,
  isFileTranslationPipelineFormat,
  planFileTranslationChunks,
} from "./file-translation-pipeline-plan";
import { reviewPipelineAnswers } from "./file-translation-pipeline-review";

const term = (sourceTerm: string, targetTerm: string, targetLocale: string) => ({
  sourceTerm,
  targetTerm,
  targetLocale,
  forbidden: false,
  caseSensitive: false,
});

describe("file translation pipeline plan", () => {
  it("takes key-value formats and leaves documents, Office files and media to the sandbox", () => {
    expect(isFileTranslationPipelineFormat("json")).toBe(true);
    expect(isFileTranslationPipelineFormat("xliff")).toBe(true);
    for (const format of ["markdown", "html", "docx", "xlsx", "pdf", "png", "mp4"]) {
      expect(isFileTranslationPipelineFormat(format)).toBe(false);
    }
  });

  it("keeps a job's progress events near the cap whatever its size", () => {
    expect(fileTranslationPipelineProgressStep(10, 2)).toBe(1);
    expect(fileTranslationPipelineProgressStep(30_000, 10)).toBe(1_000);
    expect(fileTranslationPipelineProgressStep(0, 0)).toBe(1);
  });

  it("splits pending strings into chunks in file order", () => {
    const chunks = planFileTranslationChunks(
      Array.from({ length: 85 }, (_, index) => index),
      40,
    );
    expect(chunks.map((chunk) => chunk.length)).toEqual([40, 40, 5]);
    expect(chunks[2]).toEqual([80, 81, 82, 83, 84]);
  });

  it("gives a chunk only the glossary terms its own strings use, for its language", () => {
    const context = {
      projectName: "Project",
      glossaryTerms: [
        term("checkout", "paiement", "fr-FR"),
        term("cart", "panier", "fr-FR"),
        term("checkout", "Kasse", "de-DE"),
      ],
    };
    const chunkContext = fileTranslationChunkContext(context, "fr-FR", ["Go to checkout"]);
    expect(chunkContext.glossaryTerms?.map((entry) => entry.targetTerm)).toEqual(["paiement"]);
  });

  it("caps retry feedback and drops repeats", () => {
    const lines = Array.from({ length: 50 }, (_, index) => `line ${index % 30}`);
    const capped = capFeedback(lines);
    expect(capped).toHaveLength(FILE_TRANSLATION_PIPELINE_MAX_FEEDBACK_LINES);
    expect(new Set(capped).size).toBe(capped.length);
  });
});

describe("file translation pipeline review", () => {
  const glossaryTerms = [term("checkout", "paiement", "fr-FR")];
  const row = (key: string, text: string, glossaryRetried = false) => ({
    locale: "fr-FR",
    key,
    sourceText: key === "price" ? "Pay ⟦AMOUNT1⟧ at checkout" : "Go to checkout",
    text,
    glossaryRetried,
  });

  it("accepts good answers and sends back the rest with feedback", () => {
    const reviewed = reviewPipelineAnswers({
      rows: [row("good", "Aller au paiement"), row("bad", "Aller à la caisse")],
      finalRound: false,
      glossaryTerms,
      placeholderPatterns: [],
      strictTerminology: false,
    });
    expect(reviewed.outcomes).toEqual([
      { locale: "fr-FR", key: "good", status: "accepted", glossaryRetried: false },
      { locale: "fr-FR", key: "bad", status: "pending", glossaryRetried: true },
    ]);
    expect(reviewed.retryCount).toBe(1);
    expect(reviewed.feedbackByLocale["fr-FR"]?.[0]).toContain("paiement");
  });

  it("fails what the last round still gets wrong", () => {
    const reviewed = reviewPipelineAnswers({
      rows: [row("price", "Payer à la caisse")],
      finalRound: true,
      glossaryTerms: [],
      placeholderPatterns: ["⟦[A-Z]+[0-9]+⟧"],
      strictTerminology: false,
    });
    expect(reviewed.outcomes[0]?.status).toBe("failed");
  });

  it("saves a retried answer that still breaks a term for review", () => {
    const reviewed = reviewPipelineAnswers({
      rows: [row("bad", "Aller à la caisse", true)],
      finalRound: false,
      glossaryTerms,
      placeholderPatterns: [],
      strictTerminology: false,
    });
    expect(reviewed.outcomes[0]?.status).toBe("review");
    expect(reviewed.retryCount).toBe(0);
  });
});
