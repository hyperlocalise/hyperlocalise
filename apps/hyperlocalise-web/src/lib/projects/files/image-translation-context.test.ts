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

import { validateGlossaryTermsInTranslation } from "@/lib/glossary/validate-glossary-terms-in-translation";
import type { SandboxTranslationContext } from "@/lib/translation/domain";
import { translationPromptPolicy } from "@/lib/translation/generation";

import {
  buildImageTranslationContextLines,
  checkableImageGlossaryTerms,
  imageGlossaryRetryFeedback,
  imageTextFromRegions,
  validateImageGlossary,
} from "./image-translation-context";

const context: SandboxTranslationContext = {
  projectName: "WEEX app",
  projectTranslationContext: "Crypto exchange marketing copy.",
  jobContext: "Spring campaign banner.",
  knowledgeMemory: "Use formal address.",
  glossaryTerms: [
    {
      sourceTerm: "Futures",
      targetTerm: "Contrats à terme",
      targetLocale: "fr-FR",
      forbidden: false,
    },
    { sourceTerm: "Futures", targetTerm: "Futurs", targetLocale: "fr-FR", forbidden: true },
    { sourceTerm: "Futures", targetTerm: "Futures", targetLocale: "de-DE", forbidden: false },
    { sourceTerm: "Spot", targetTerm: "Comptant", targetLocale: "fr-FR", forbidden: null },
  ],
};

describe("buildImageTranslationContextLines", () => {
  it("includes project context, guidelines, instructions and the locale's glossary", () => {
    const lines = buildImageTranslationContextLines({
      context,
      targetLocale: "fr-FR",
      instructions: "Keep the CTA short.",
    }).join("\n");

    expect(lines).toContain("Project: WEEX app");
    expect(lines).toContain("Project translation context: Crypto exchange marketing copy.");
    expect(lines).toContain("Job context: Spring campaign banner.");
    expect(lines).toContain("Workspace guidelines (style guide): Use formal address.");
    expect(lines).toContain("Project instructions: Keep the CTA short.");
    expect(lines).toContain("- Futures -> Contrats à terme (fr-FR)");
    expect(lines).toContain("- Futures -> Futurs (fr-FR); forbidden");
    expect(lines).not.toContain("(de-DE)");
  });

  it("adds retry feedback and stays empty without context", () => {
    expect(buildImageTranslationContextLines({ context: null, targetLocale: "fr-FR" })).toEqual([]);
    expect(
      buildImageTranslationContextLines({
        context: null,
        targetLocale: "fr-FR",
        retryFeedback: 'Use "Contrats à terme" for "Futures".',
      }).join("\n"),
    ).toContain('Use "Contrats à terme" for "Futures".');
  });
});

describe("image glossary QA", () => {
  it("only checks terms the source contains that are preferred or forbidden", () => {
    expect(
      checkableImageGlossaryTerms({ context, targetLocale: "fr-FR", sourceText: "Spot trading" }),
    ).toEqual([]);
    expect(
      checkableImageGlossaryTerms({ context, targetLocale: "fr-FR", sourceText: "Trade futures" }),
    ).toHaveLength(2);
  });

  it("flags missing preferred terms and forbidden terms in text read off the image", () => {
    const failures = validateImageGlossary({
      context,
      targetLocale: "fr-FR",
      sourceText: imageTextFromRegions([{ text: "Trade Futures" }, { text: " Sign up " }]),
      targetText: "Tradez les Futurs\nInscrivez-vous",
    });

    expect(failures.map((failure) => failure.reason).sort()).toEqual([
      "contains_forbidden_term",
      "missing_preferred_term",
    ]);
    expect(imageGlossaryRetryFeedback(failures).split("\n").sort()).toEqual([
      'Do not use "Futurs" for "Futures".',
      'Use "Contrats à terme" for "Futures".',
    ]);
  });

  it("passes when the image follows the glossary", () => {
    expect(
      validateImageGlossary({
        context,
        targetLocale: "fr-FR",
        sourceText: "Trade Futures",
        targetText: "Négociez des Contrats à terme",
      }),
    ).toEqual([]);
  });
});

describe("text and image job parity", () => {
  const sourceText = "Trade Futures";
  const frTerms = context.glossaryTerms!.filter((term) => term.targetLocale === "fr-FR");

  it("gives the image prompt the same glossary rules as the text prompt", () => {
    const textPrompt = translationPromptPolicy.buildSandboxConfigPrompt(
      { ...context, glossaryTerms: frTerms },
      null,
    );
    const imagePrompt = buildImageTranslationContextLines({ context, targetLocale: "fr-FR" }).join(
      "\n",
    );

    for (const line of [
      "- Futures -> Contrats à terme (fr-FR)",
      "- Futures -> Futurs (fr-FR); forbidden",
    ]) {
      expect(textPrompt).toContain(line);
      expect(imagePrompt).toContain(line);
    }
  });

  it.each([
    ["follows the term", "Négociez des Contrats à terme"],
    ["misses the term", "Négociez des contrats"],
    ["uses the forbidden term", "Négociez des Futurs"],
  ])("judges the same string the same way when the output %s", (_label, translatedText) => {
    const textFailures = validateGlossaryTermsInTranslation({
      sourceText,
      translatedText,
      terms: frTerms.map((term) => ({ ...term, forbidden: term.forbidden ?? null })),
    });
    const imageFailures = validateImageGlossary({
      context,
      targetLocale: "fr-FR",
      sourceText,
      targetText: translatedText,
    });

    expect(imageFailures).toEqual(textFailures);
  });
});
