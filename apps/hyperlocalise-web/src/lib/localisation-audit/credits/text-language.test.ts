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
  dominantScript,
  expectedNonLatinScript,
  isLanguageNameLabel,
  isLatinScriptLanguage,
} from "./shared";
import { detectLatinTextLanguage, readsAsEnglish } from "./text-language";

const ENGLISH =
  "Welcome to the platform for your team. We help you ship more with the tools you have, and our guides show how it all works for teams of every size.";
const FRENCH =
  "Bienvenue sur la plateforme pour votre équipe. Nous vous aidons avec des outils simples et nos guides sont pour les équipes de toutes tailles dans cette page.";
const SPANISH =
  "Bienvenido a la plataforma para tu equipo. Te ayudamos a crear más con las herramientas que ya tienes, y nuestras guías muestran cómo funciona todo para los equipos de cualquier tamaño, también para el tuyo y sus clientes.";

describe("detectLatinTextLanguage", () => {
  it("tells English and French apart", () => {
    expect(detectLatinTextLanguage(ENGLISH, ["en", "fr"])).toBe("en");
    expect(detectLatinTextLanguage(FRENCH, ["en", "fr"])).toBe("fr");
  });

  it("does not read Spanish as French", () => {
    expect(detectLatinTextLanguage(SPANISH, ["fr", "es"])).toBe("es");
  });

  it("returns null for short text or a single profiled language", () => {
    expect(detectLatinTextLanguage("Solutions Documentation Contact", ["en", "fr"])).toBeNull();
    expect(detectLatinTextLanguage(ENGLISH, ["en", "id"])).toBeNull();
  });
});

describe("isLanguageNameLabel", () => {
  it("matches language switcher labels", () => {
    expect(isLanguageNameLabel("Français")).toBe(true);
    expect(isLanguageNameLabel("Deutsch (DE)")).toBe(true);
    expect(isLanguageNameLabel("English - US")).toBe(true);
    expect(isLanguageNameLabel("日本語")).toBe(true);
  });

  it("does not match ordinary labels", () => {
    expect(isLanguageNameLabel("Solutions")).toBe(false);
    expect(isLanguageNameLabel("Get started")).toBe(false);
  });
});

describe("readsAsEnglish", () => {
  it("reads English prose as English and Polish prose as not English", () => {
    expect(readsAsEnglish(ENGLISH)).toBe(true);
    expect(
      readsAsEnglish(
        "Witamy na platformie dla Twojego zespołu. Pomagamy szybciej dostarczać produkty, a nasze przewodniki pokazują, jak to wszystko działa dla zespołów każdej wielkości i branży.",
      ),
    ).toBe(false);
  });
});

describe("script helpers", () => {
  it("uses the likely script of a language", () => {
    expect(isLatinScriptLanguage("fr")).toBe(true);
    expect(isLatinScriptLanguage("hi")).toBe(false);
    expect(expectedNonLatinScript("hi")).toBe("other");
    expect(expectedNonLatinScript("el")).toBe("greek");
    expect(expectedNonLatinScript("ru")).toBe("cyrillic");
    expect(expectedNonLatinScript("zh-tw")).toBe("cjk");
  });

  it("treats dual-script languages as Latin unless the script is explicit", () => {
    expect(isLatinScriptLanguage("sr")).toBe(true);
    expect(isLatinScriptLanguage("sr-Cyrl")).toBe(false);
  });

  it("counts Greek letters and returns other for text without letters", () => {
    expect(dominantScript("Καλώς ήρθατε στην πλατφόρμα iPhone")).toBe("greek");
    expect(dominantScript("12 345 — 678")).toBe("other");
    expect(dominantScript("Équipe générale")).toBe("latin");
  });
});
