import { describe, expect, it } from "vite-plus/test";

import { translationJobKeyInput } from "./translation-job-key-input";

const term = (targetTerm: string, targetLocale: string) => ({
  sourceTerm: "Text",
  targetTerm,
  targetLocale,
  forbidden: false,
  description: "Internal note",
});

const input = {
  sourceText: "Text",
  targetLocale: "fr-FR",
  model: { provider: "openai", model: "gpt-5", credentialSource: "gateway" },
  engine: "llm",
  context: {
    glossaryTerms: [term("Texte", "fr-FR"), term("Text", "de-DE")],
    translationMemoryMatches: [
      { sourceText: "Texts", targetText: "Textes", targetLocale: "fr-FR", matchScore: 88.6 },
      { sourceText: "Texts", targetText: "Texte", targetLocale: "de-DE", matchScore: 88.6 },
    ],
  },
  guidelines: {
    documents: [
      { documentId: "1", revisionId: "1", version: 1, title: "All", mandatory: true },
      {
        documentId: "2",
        revisionId: "2",
        version: 1,
        title: "DE",
        mandatory: false,
        locale: "de-DE",
      },
    ],
  },
  projectContext: ` ${"é".repeat(700)}`,
  stringContext: null,
  screenshot: true,
  retried: true,
} as unknown as Parameters<typeof translationJobKeyInput>[0];

describe("translationJobKeyInput", () => {
  it("keeps one language's terms, matches and guidelines, and the start of long context", () => {
    const kept = translationJobKeyInput(input);
    expect(kept.glossaryTerms).toEqual([
      {
        sourceTerm: "Text",
        targetTerm: "Texte",
        targetLocale: "fr-FR",
        forbidden: false,
        caseSensitive: false,
      },
    ]);
    expect(kept.matches).toMatchObject([{ source: "Texts", target: "Textes", score: 89 }]);
    expect(kept.guidelines.map(({ title }) => title)).toEqual(["All"]);
    expect(kept.projectContext).toBe("é".repeat(600));
    expect(kept.stringContext).toBe("");
  });

  it("says that a machine translation engine was sent the text alone", () => {
    expect(translationJobKeyInput({ ...input, engine: "machine_translation" })).toMatchObject({
      sourceText: "Text",
      glossaryTerms: [],
      matches: [],
      guidelines: [],
      projectContext: "",
      screenshot: false,
      retried: false,
    });
  });
});
