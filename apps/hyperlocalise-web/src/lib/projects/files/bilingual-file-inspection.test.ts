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
import JSZip from "jszip";
import { describe, expect, it } from "vite-plus/test";

import {
  inspectBilingualFile,
  inspectTranslationFile,
  inspectBilingualXliff,
  inspectXcstrings,
  isTranslationFileCompatible,
  isDifferentLanguage,
  matchProjectLocale,
  matchProjectLocaleInFilename,
  matchProjectLocaleInPath,
  matchSourcePathForTranslationFile,
  readFileSourceLocale,
  removeXliffTargets,
  xliffUnitKeyAliases,
} from "./bilingual-file-inspection";

describe("xliffUnitKeyAliases", () => {
  it("maps Crowdin XLIFF 2.0 unit ids to the keys their names carry", () => {
    const text = `<xliff version="2.0" srcLang="en" trgLang="fr" xmlns="urn:oasis:names:tc:xliff:document:2.0">
  <file id="5141" original="/src/locales/en/common.json">
    <unit id="u610579" name="common.systemDefault"><segment><source>System Default</source><target>Préférences système</target></segment></unit>
    <unit id="u610581" name="common.a&amp;b"><segment><source>A</source></segment></unit>
  </file>
</xliff>`;
    expect(xliffUnitKeyAliases(text)).toEqual({
      u610579: "common.systemDefault",
      u610581: "common.a&b",
    });
  });

  it("reads XLIFF 1.2 resname and skips units without a different alias", () => {
    const text = `<xliff version="1.2"><file><body>
      <trans-unit id="1" resname="home.title"><source>Home</source></trans-unit>
      <trans-unit id="home.subtitle" resname="home.subtitle"><source>Sub</source></trans-unit>
      <trans-unit id="plain"><source>Plain</source></trans-unit>
    </body></file></xliff>`;
    expect(xliffUnitKeyAliases(text)).toEqual({ "1": "home.title" });
  });

  it("keeps a character reference that names no real code point", () => {
    const text = `<trans-unit id="1" resname="a&#1114112;b"><source>A</source></trans-unit>`;
    expect(xliffUnitKeyAliases(text)).toEqual({ "1": "a&#1114112;b" });
  });

  it("reads attributes after a quoted value that holds >", () => {
    const text = `<trans-unit resname="a>b" id="1"><source>A</source></trans-unit>`;
    expect(xliffUnitKeyAliases(text)).toEqual({ "1": "a>b" });
  });
});

const XLIFF_12 = `<?xml version="1.0" encoding="UTF-8"?>
<xliff version="1.2">
  <file original="backend" source-language="en-US" target-language="fr-FR" datatype="plaintext">
    <body>
      <trans-unit id="a"><source>Saved filters</source><target>Filtres enregistrés</target></trans-unit>
      <trans-unit id="b"><source>Saved <ph id="n">{name}</ph></source><target><ph id="n">{name}</ph></target></trans-unit>
      <trans-unit id="c"><source>Delete</source><target></target></trans-unit>
      <trans-unit id="d"><source>Rename</source><target/></trans-unit>
      <trans-unit id="e"><source>Share</source></trans-unit>
    </body>
  </file>
</xliff>`;

const XLIFF_20 = `<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="de_DE">
  <file id="f"><unit id="a"><segment><source>Hello</source><target state="translated">Hallo</target></segment></unit></file>
</xliff>`;

const XCSTRINGS = JSON.stringify({
  sourceLanguage: "en",
  version: "1.0",
  strings: {
    greeting: {
      localizations: {
        en: { stringUnit: { state: "translated", value: "Hello" } },
        fr: { stringUnit: { state: "translated", value: "Bonjour" } },
        de: { stringUnit: { state: "new", value: "" } },
      },
    },
    items: {
      localizations: {
        en: { variations: { plural: { one: { stringUnit: { value: "%d item" } } } } },
        fr: {
          variations: {
            plural: {
              one: { stringUnit: { state: "translated", value: "%d article" } },
              other: { stringUnit: { state: "translated", value: "%d articles" } },
            },
          },
        },
        de: {
          variations: {
            plural: { one: { stringUnit: { state: "translated", value: "%d Artikel" } } },
          },
        },
      },
    },
    brand: { shouldTranslate: false, localizations: {} },
    untouched: {},
  },
});

describe("inspectBilingualXliff", () => {
  it("reads XLIFF 1.2 locales and counts translated units", () => {
    expect(inspectBilingualXliff(XLIFF_12)).toEqual({
      format: "xliff",
      sourceLocale: "en-US",
      totalUnits: 5,
      targets: [{ locale: "fr-FR", translatedUnits: 2 }],
    });
  });

  it("reads XLIFF 2.x locales from the root element", () => {
    expect(inspectBilingualXliff(XLIFF_20)).toEqual({
      format: "xliff",
      sourceLocale: "en",
      totalUnits: 1,
      targets: [{ locale: "de_DE", translatedUnits: 1 }],
    });
  });

  it("ignores text that is not XLIFF", () => {
    expect(inspectBilingualXliff('{"a":"b"}')).toBeNull();
  });

  it("skips suggested matches when counting units", () => {
    const text = `<xliff version="1.2"><file source-language="en" target-language="fr"><body>
      <trans-unit id="a"><source>Hi</source><target></target>
        <alt-trans match-quality="80"><source>Hi</source><target>Salut</target></alt-trans>
      </trans-unit>
      <trans-unit id="b"><source>Bye</source><alt-trans/></trans-unit>
    </body></file></xliff>`;
    expect(inspectBilingualXliff(text)).toEqual({
      format: "xliff",
      sourceLocale: "en",
      totalUnits: 2,
      targets: [{ locale: "fr", translatedUnits: 0 }],
    });
  });

  it("does not let a self-closing <target/> run on into the next unit", () => {
    const text = `<xliff version="1.2"><file source-language="en" target-language="fr"><body>
      <trans-unit id="a"><source>A</source><target/></trans-unit>
      <trans-unit id="b"><source>B</source><target></target></trans-unit>
      <trans-unit id="c"><source>C</source><target state="translated">Cfr</target></trans-unit>
    </body></file></xliff>`;
    expect(inspectBilingualXliff(text)).toEqual({
      format: "xliff",
      sourceLocale: "en",
      totalUnits: 3,
      targets: [{ locale: "fr", translatedUnits: 1 }],
    });
  });

  it("does not let a self-closing suggestion swallow the next unit", () => {
    const text = `<xliff version="1.2"><file source-language="en" target-language="fr"><body>
      <trans-unit id="a"><source>A</source><alt-trans/></trans-unit>
      <trans-unit id="b"><source>B</source><target>Bfr</target>
        <alt-trans><source>B</source><target>Bfr2</target></alt-trans>
      </trans-unit>
    </body></file></xliff>`;
    expect(inspectBilingualXliff(text)).toEqual({
      format: "xliff",
      sourceLocale: "en",
      totalUnits: 2,
      targets: [{ locale: "fr", translatedUnits: 1 }],
    });
  });

  it("skips XLIFF 2.x match-module suggestions", () => {
    const text = `<xliff version="2.0" srcLang="en" trgLang="de"><file id="f"><unit id="a">
      <mtc:matches><mtc:match ref="#s"><source>Hi</source><target>Hallo</target></mtc:match></mtc:matches>
      <segment><source>Hi</source></segment>
    </unit></file></xliff>`;
    expect(inspectBilingualXliff(text)?.totalUnits).toBe(1);
    expect(inspectBilingualXliff(text)?.targets).toEqual([{ locale: "de", translatedUnits: 0 }]);
  });

  it("reads elements with a namespace prefix", () => {
    const text = `<xlf:xliff version="1.2"><xlf:file source-language="en" target-language="fr"><xlf:body>
      <xlf:trans-unit id="a"><xlf:source>Hi</xlf:source><xlf:target>Salut</xlf:target></xlf:trans-unit>
    </xlf:body></xlf:file></xlf:xliff>`;
    expect(inspectBilingualXliff(text)).toEqual({
      format: "xliff",
      sourceLocale: "en",
      totalUnits: 1,
      targets: [{ locale: "fr", translatedUnits: 1 }],
    });
  });

  it("reads a tag whose quoted attribute holds >", () => {
    const text = `<xliff version="1.2"><file original="a>b" source-language="en" target-language="fr">
      <body><trans-unit id="a"><source>Hi</source><target note="x>y">Salut</target></trans-unit></body>
    </file></xliff>`;
    expect(inspectBilingualXliff(text)?.targets).toEqual([{ locale: "fr", translatedUnits: 1 }]);
  });
});

describe("inspectXcstrings", () => {
  it("counts each locale's translated strings, plurals included", () => {
    expect(inspectXcstrings(XCSTRINGS)).toEqual({
      format: "xcstrings",
      sourceLocale: "en",
      totalUnits: 3,
      targets: [
        { locale: "de", translatedUnits: 1 },
        { locale: "fr", translatedUnits: 2 },
      ],
    });
  });

  it("ignores text that is not a String Catalog", () => {
    expect(inspectXcstrings('{"a":"b"}')).toBeNull();
    expect(inspectXcstrings("not json")).toBeNull();
  });
});

describe("inspectBilingualFile", () => {
  it("reports an XLIFF file that carries translations", async () => {
    const summary = await inspectBilingualFile(new File([XLIFF_12], "messages.xlf"));
    expect(summary?.targets[0]?.locale).toBe("fr-FR");
  });

  it("reports a String Catalog with translated locales", async () => {
    const summary = await inspectBilingualFile(new File([XCSTRINGS], "Localizable.xcstrings"));
    expect(summary?.targets.map((target) => target.locale)).toEqual(["de", "fr"]);
  });

  it("skips a String Catalog with only its source language", async () => {
    const sourceOnly = JSON.stringify({
      sourceLanguage: "en",
      strings: { greeting: { localizations: { en: { stringUnit: { value: "Hello" } } } } },
    });
    await expect(
      inspectBilingualFile(new File([sourceOnly], "Localizable.xcstrings")),
    ).resolves.toBeNull();
  });

  it("skips XLIFF files with no translations and other formats", async () => {
    const empty = XLIFF_12.replace(/<target>[^<]*<\/target>/g, "<target></target>").replace(
      /<target><ph id="n">\{name\}<\/ph><\/target>/,
      "<target></target>",
    );
    await expect(inspectBilingualFile(new File([empty], "messages.xliff"))).resolves.toBeNull();
    await expect(inspectBilingualFile(new File([XLIFF_12], "messages.json"))).resolves.toBeNull();
  });
});

describe("readFileSourceLocale", () => {
  const PADDING = " ".repeat(21 * 1024 * 1024);

  it("reads files too large for the translation preview", async () => {
    const xliff = new File([XLIFF_12, PADDING], "messages.xlf");
    const catalog = new File([XCSTRINGS, PADDING], "Localizable.xcstrings");
    await expect(inspectBilingualFile(xliff)).resolves.toBeNull();
    await expect(readFileSourceLocale(xliff)).resolves.toBe(
      inspectBilingualXliff(XLIFF_12)?.sourceLocale,
    );
    await expect(readFileSourceLocale(catalog)).resolves.toBe("en");
  });

  it("reads past a long comment before the first tag", async () => {
    const comment = `<!-- ${"x".repeat(100 * 1024)} -->`;
    const file = new File(
      [comment, '<xliff version="2.0" srcLang="de-DE"></xliff>'],
      "messages.xliff",
    );
    await expect(readFileSourceLocale(file)).resolves.toBe("de-DE");
  });

  it("gives null for other formats", async () => {
    await expect(readFileSourceLocale(new File([XLIFF_12], "messages.json"))).resolves.toBeNull();
  });
});

describe("matchProjectLocale", () => {
  it("matches ignoring case and separators", () => {
    expect(matchProjectLocale("fr_fr", ["de-DE", "fr-FR"])).toBe("fr-FR");
  });

  it("matches a bare language to its only target locale", () => {
    expect(matchProjectLocale("fr", ["de-DE", "fr-FR"])).toBe("fr-FR");
    expect(matchProjectLocale("fr", ["fr-CA", "fr-FR"])).toBeNull();
  });

  it("matches a regional locale to the plain language the project translates", () => {
    expect(matchProjectLocale("fr-FR", ["de", "fr"])).toBe("fr");
  });

  it("does not guess a region the project lacks", () => {
    expect(matchProjectLocale("fr-CA", ["fr-FR"])).toBeNull();
    expect(matchProjectLocale(null, ["fr-FR"])).toBeNull();
  });
});

describe("isDifferentLanguage", () => {
  it("compares languages, not regions", () => {
    expect(isDifferentLanguage("de-DE", "en-US")).toBe(true);
    expect(isDifferentLanguage("en", "en-US")).toBe(false);
    expect(isDifferentLanguage("en_GB", "en-US")).toBe(false);
  });

  it("does not object to an unknown locale", () => {
    expect(isDifferentLanguage(null, "en-US")).toBe(false);
    expect(isDifferentLanguage("de-DE", null)).toBe(false);
  });
});

describe("matchProjectLocaleInPath", () => {
  const targets = ["fr-FR", "fr-CA", "de-DE", "id", "sr-Latn", "pt-BR", "zh-Hans"];

  it.each([
    ["res/values-de/strings.xml", "de-DE"],
    ["values-fr-rCA/strings.xml", "fr-CA"],
    ["values-fr-rFR-night/strings.xml", "fr-FR"],
    ["values-b+sr+Latn/strings.xml", "sr-Latn"],
    ["values-in/strings.xml", "id"],
    ["App/de.lproj/Localizable.strings", "de-DE"],
    ["zh-Hans.lproj/Localizable.strings", "zh-Hans"],
    ["locales/pt_BR/LC_MESSAGES/app.po", "pt-BR"],
    ["locales/de/common.json", "de-DE"],
    ["de/app.fr-FR.json", "fr-FR"],
  ])("reads %s as %s", (path, locale) => {
    expect(matchProjectLocaleInPath(path, targets)).toBe(locale);
  });

  it.each([
    "strings.xml",
    "res/values/strings.xml",
    "res/values-night/strings.xml",
    "res/values-v21/strings.xml",
    "res/values-sw600dp/strings.xml",
    "values-fr/strings.xml",
    "Base.lproj/Localizable.strings",
    "es.lproj/Localizable.strings",
  ])("finds no single target locale in %s", (path) => {
    expect(matchProjectLocaleInPath(path, targets)).toBeNull();
  });
});

describe("matchProjectLocaleInFilename", () => {
  const targets = ["fr-FR", "de-DE", "it-IT"];

  it.each([
    ["fr-FR.json", "fr-FR"],
    ["fr_fr.json", "fr-FR"],
    ["app.de-DE.json", "de-DE"],
    ["app_de_DE.json", "de-DE"],
    ["de-DE.app.json", "de-DE"],
    ["fr.json", "fr-FR"],
    ["app.fr.json", "fr-FR"],
    ["fr.app.json", "fr-FR"],
  ])("reads the locale of %s", (filename, locale) => {
    expect(matchProjectLocaleInFilename(filename, targets)).toBe(locale);
  });

  it.each(["messages.json", "sign-it.json", "es-ES.json", "fr-CA.json"])(
    "does not guess for %s",
    (filename) => {
      expect(matchProjectLocaleInFilename(filename, targets)).toBeNull();
    },
  );

  it("prefers the most specific locale", () => {
    expect(matchProjectLocaleInFilename("app.zh-Hant-TW.json", ["zh-TW", "zh-Hant-TW"])).toBe(
      "zh-Hant-TW",
    );
  });
});

describe("matchSourcePathForTranslationFile", () => {
  const sourcePaths = ["checkout/acme-checkout.xliff", "locales/en.json", "docs/report.xls"];

  it("matches the same file name", () => {
    expect(matchSourcePathForTranslationFile("acme-checkout.xliff", sourcePaths)).toBe(
      "checkout/acme-checkout.xliff",
    );
  });

  it("matches a name carrying the locale", () => {
    for (const filename of [
      "acme-checkout.fr-FR.xlf",
      "acme-checkout_fr.xliff",
      "fr.acme-checkout.xlf",
    ]) {
      expect(
        matchSourcePathForTranslationFile(filename, [...sourcePaths, "other/menu.xliff"], {
          locale: "fr-FR",
        }),
      ).toBe("checkout/acme-checkout.xliff");
    }
  });

  it("falls back to the only source file of that format", () => {
    expect(matchSourcePathForTranslationFile("fr.json", sourcePaths)).toBe("locales/en.json");
    expect(matchSourcePathForTranslationFile("report-fr.xlsx", sourcePaths)).toBe(
      "docs/report.xls",
    );
  });

  it("gives up when several files could match", () => {
    expect(
      matchSourcePathForTranslationFile("fr.json", ["a/en.json", "b/en.json"], { locale: "fr" }),
    ).toBeNull();
    expect(matchSourcePathForTranslationFile("fr.po", sourcePaths)).toBeNull();
  });

  it("matches a source name that carries the source locale", () => {
    expect(
      matchSourcePathForTranslationFile(
        "messages.fr.json",
        ["locales/messages.en.json", "locales/errors.en.json"],
        { locale: "fr", sourceLocale: "en" },
      ),
    ).toBe("locales/messages.en.json");
  });

  it("matches an XLIFF file by name across formats before guessing", () => {
    expect(
      matchSourcePathForTranslationFile("app.fr.xliff", ["glossary.xliff", "app.json"], {
        locale: "fr",
      }),
    ).toBe("app.json");
    expect(
      matchSourcePathForTranslationFile("menu.fr.xliff", ["glossary.xliff", "app.json"], {
        locale: "fr",
      }),
    ).toBeNull();
  });

  it("lets an XLIFF file match a source of another format", () => {
    expect(
      matchSourcePathForTranslationFile("home.fr.xliff", ["marketing/home.json", "app/en.yaml"], {
        locale: "fr",
      }),
    ).toBe("marketing/home.json");
  });
});

describe("isTranslationFileCompatible", () => {
  it("accepts the source format and XLIFF", () => {
    expect(isTranslationFileCompatible("fr.json", "locales/en.json")).toBe(true);
    expect(isTranslationFileCompatible("fr.xliff", "locales/en.json")).toBe(true);
    expect(isTranslationFileCompatible("report-fr.xlsx", "docs/report.xls")).toBe(true);
    expect(isTranslationFileCompatible("fr.yml", "config/en.yaml")).toBe(true);
  });

  it("rejects another format", () => {
    expect(isTranslationFileCompatible("fr.po", "locales/en.json")).toBe(false);
    expect(isTranslationFileCompatible("fr.json", "messages.xliff")).toBe(false);
  });
});

describe("removeXliffTargets", () => {
  const strip = (text: string) => removeXliffTargets(Buffer.from(text)).toString();

  it("removes every translation and leaves the source text as written", () => {
    expect(
      strip(
        `<trans-unit id="pay"><source>Pay – now</source><target state="final">Payer</target></trans-unit>` +
          `<unit id="back"><segment><source>Back</source><xlf:target note="a>b">Re<g id="1">tour</g></xlf:target></segment></unit>` +
          `<unit id="new"><segment><source>New</source><target/></segment></unit>`,
      ),
    ).toBe(
      `<trans-unit id="pay"><source>Pay – now</source></trans-unit>` +
        `<unit id="back"><segment><source>Back</source></segment></unit>` +
        `<unit id="new"><segment><source>New</source></segment></unit>`,
    );
  });

  it("leaves a target tag inside a comment or CDATA alone", () => {
    const text = `<!-- <target> --><source><![CDATA[<target>x</target>]]></source>`;
    expect(strip(`${text}<target><![CDATA[a</target>b]]></target><note>n</note>`)).toBe(
      `${text}<note>n</note>`,
    );
  });

  it("keeps the bytes of a file that is not UTF-8", () => {
    const content = Buffer.concat([Buffer.from("<source>caf"), Buffer.from([0xe9, 0xff])]);
    expect(removeXliffTargets(content)).toEqual(content);
    // As a workflow step gets it.
    expect(removeXliffTargets(new Uint8Array(content))).toEqual(content);
  });
});

describe("Trados and memoQ files", () => {
  const trados = `<xliff version="1.2" xmlns:sdl="http://sdl.com/FileTypes/SdlXliff/1.0"><file source-language="en-US" target-language="fr-FR"><body><trans-unit id="a"><source>One. Two. Three.</source><seg-source><g id="1"><mrk mtype="seg" mid="1">One.</mrk> <mrk mtype="seg" mid="2">Two.</mrk> <mrk mtype="seg" mid="3">Three.</mrk></g></seg-source><target><g id="1"><mrk mtype="seg" mid="1"><mrk mtype="x-sdl-comment" sdl:cid="c">Un.</mrk></mrk> <mrk mtype="seg" mid="2"/> <mrk mtype="seg" mid="3"></mrk></g></target></trans-unit></body></file></xliff>`;
  const memoQ = `<xliff version="1.2" xmlns:mq="MQXliff"><file source-language="en" target-language="fr"><body><trans-unit id="1" mq:status="ManuallyConfirmed"><source>Hello</source><target>Bonjour</target><mq:historical-unit id="0"><source>Hi</source><target>Salut</target></mq:historical-unit></trans-unit><trans-unit id="2"><source>Bye</source><target></target></trans-unit></body></file></xliff>`;

  it("counts the segments of a Trados file, not its units", async () => {
    await expect(inspectBilingualFile(new File([trados], "menu.sdlxliff"))).resolves.toEqual({
      format: "xliff",
      sourceLocale: "en-US",
      totalUnits: 3,
      targets: [{ locale: "fr-FR", translatedUnits: 1 }],
    });
  });

  it("leaves memoQ's earlier versions out of the count", async () => {
    await expect(inspectTranslationFile(new File([memoQ], "a.mqxliff"))).resolves.toMatchObject({
      totalUnits: 2,
      targets: [{ locale: "fr", translatedUnits: 1 }],
    });
  });

  it("reads the document inside a zipped memoQ file", async () => {
    const archive = new JSZip();
    archive.file("document.mqxliff", memoQ);
    archive.file("skeleton.xml", "<skeleton/>");
    const file = new File([await archive.generateAsync({ type: "arraybuffer" })], "a.mqxlz");

    await expect(inspectTranslationFile(file)).resolves.toMatchObject({ totalUnits: 2 });
    await expect(readFileSourceLocale(file)).resolves.toBe("en");
  });

  it("fits only a source file of the same tool", () => {
    expect(isTranslationFileCompatible("menu.mqxlz", "menu.mqxliff")).toBe(true);
    expect(isTranslationFileCompatible("menu.sdlxliff", "menu.docx")).toBe(false);
  });
});
