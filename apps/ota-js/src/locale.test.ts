import { describe, expect, it } from "vite-plus/test";

import vectors from "../test-vectors/locale.json";
import { resolveLocale } from "./locale";

type LocaleCase = {
  name: string;
  languages: string[];
  language_mapping?: Record<string, string>;
  requested: string;
  expected: string | null;
};

describe("resolveLocale", () => {
  it.each(vectors.cases as LocaleCase[])("$name", (testCase) => {
    const { languages, language_mapping = {}, requested, expected } = testCase;
    expect(resolveLocale({ languages, language_mapping }, requested) ?? null).toBe(expected);
  });
});
