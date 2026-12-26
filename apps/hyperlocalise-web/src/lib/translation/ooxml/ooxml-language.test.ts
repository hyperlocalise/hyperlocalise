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

import { setHtmlDocumentLanguage } from "@/lib/projects/files/html-document-language";
import { isOk } from "@/lib/primitives/result/results";

import { applyDocxTranslations } from "./docx-document";
import {
  setDocxStylesLanguage,
  setPptxPartLanguage,
  setPptxPartRightToLeft,
} from "./ooxml-language";
import { applyPptxTranslations } from "./pptx-deck";

// The same cases as the Go writer's ooxml_language_test.go, which go-svc downloads use.
const DOCUMENT = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body><w:p><w:r><w:rPr><w:lang w:val="en-US" w:eastAsia="ja-JP"/></w:rPr><w:t>Hello</w:t></w:r></w:p></w:body></w:document>`;
const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="160"/></w:pPr></w:pPrDefault></w:docDefaults></w:styles>`;

async function zipParts(parts: Record<string, string>): Promise<Uint8Array> {
  const zip = new JSZip();
  for (const [name, content] of Object.entries(parts)) zip.file(name, content);
  return zip.generateAsync({ type: "uint8array" });
}

async function readParts(content: Uint8Array): Promise<Record<string, string>> {
  const zip = await JSZip.loadAsync(content);
  const parts: Record<string, string> = {};
  for (const file of Object.values(zip.files)) {
    if (!file.dir) parts[file.name] = await file.async("string");
  }
  return parts;
}

describe("applyDocxTranslations with a target locale", () => {
  it("sets the target language on the text and the document defaults", async () => {
    const template = await zipParts({ "word/document.xml": DOCUMENT, "word/styles.xml": STYLES });
    const result = await applyDocxTranslations(template, {}, { targetLocale: "fr_FR" });
    if (!isOk(result)) throw new Error(result.error.code);
    const parts = await readParts(result.value);
    expect(parts["word/document.xml"]).toContain('<w:lang w:val="fr-FR" w:eastAsia="ja-JP"/>');
    expect(parts["word/styles.xml"]).toContain('<w:sz w:val="22"/><w:lang w:val="fr-FR"/></w:rPr>');
    expect(parts["word/styles.xml"]).not.toContain("w:bidi");
  });

  it("reads right to left for Arabic", async () => {
    const template = await zipParts({ "word/document.xml": DOCUMENT, "word/styles.xml": STYLES });
    const result = await applyDocxTranslations(template, {}, { targetLocale: "ar-SA" });
    if (!isOk(result)) throw new Error(result.error.code);
    const parts = await readParts(result.value);
    expect(parts["word/document.xml"]).toContain(
      '<w:lang w:val="en-US" w:eastAsia="ja-JP" w:bidi="ar-SA"/>',
    );
    expect(parts["word/styles.xml"]).toContain(
      '<w:rPr><w:rFonts w:ascii="Calibri"/><w:sz w:val="22"/><w:rtl/><w:lang w:bidi="ar-SA"/></w:rPr>',
    );
    expect(parts["word/styles.xml"]).toContain(
      '<w:pPr><w:bidi/><w:spacing w:after="160"/></w:pPr>',
    );
  });

  it("keeps the file as is without a target locale", async () => {
    const template = await zipParts({ "word/document.xml": DOCUMENT });
    const result = await applyDocxTranslations(template, {});
    expect(isOk(result) && result.value).toBe(template);
  });

  it("adds document defaults to styles that have none", () => {
    expect(
      setDocxStylesLanguage(
        '<w:styles xmlns:w="x"><w:style w:styleId="Normal"/></w:styles>',
        "he-IL",
      ),
    ).toBe(
      '<w:styles xmlns:w="x"><w:docDefaults><w:rPrDefault><w:rPr><w:rtl/><w:lang w:bidi="he-IL"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:bidi/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:styleId="Normal"/></w:styles>',
    );
  });
});

describe("applyPptxTranslations with a target locale", () => {
  const slide = `<p:sld xmlns:a="a" xmlns:p="p"><p:cSld><p:spTree><p:sp><p:txBody><a:p><a:r><a:rPr lang="en-US" dirty="0"/><a:t>Hello</a:t></a:r></a:p><a:p><a:pPr algn="l"/><a:r><a:rPr/><a:t>World</a:t></a:r><a:endParaRPr lang="en-US"/></a:p></p:txBody></p:sp></p:spTree></p:cSld></p:sld>`;

  it("sets the language on every run", () => {
    const updated = setPptxPartLanguage(slide, "de-DE");
    expect(updated).not.toContain("en-US");
    expect(updated.match(/lang="de-DE"/g)).toHaveLength(3);
  });

  it("makes every paragraph read right to left", () => {
    const updated = setPptxPartRightToLeft(slide);
    expect(updated).toContain('<a:p><a:pPr rtl="1"/><a:r>');
    expect(updated).toContain('<a:pPr algn="l" rtl="1"/>');
  });

  it("writes language and direction into the deck's slides", async () => {
    const presentation = `<p:presentation xmlns:p="p" xmlns:a="a"><p:defaultTextStyle><a:lvl1pPr><a:defRPr lang="en-US"/></a:lvl1pPr></p:defaultTextStyle></p:presentation>`;
    const template = await zipParts({
      "ppt/presentation.xml": presentation,
      "ppt/slides/slide1.xml": slide,
    });
    const result = await applyPptxTranslations(template, {}, { targetLocale: "fa-IR" });
    if (!isOk(result)) throw new Error(result.error.code);
    const parts = await readParts(result.value);
    expect(parts["ppt/presentation.xml"]).toContain('<a:defRPr lang="fa-IR"/>');
    expect(parts["ppt/slides/slide1.xml"]).toContain('<a:rPr lang="fa-IR" dirty="0"/>');
    expect(parts["ppt/slides/slide1.xml"]).toContain('<a:p><a:pPr rtl="1"/><a:r>');
  });
});

describe("setHtmlDocumentLanguage", () => {
  it.each([
    [
      '<!DOCTYPE html>\n<html lang="en"><head></head></html>',
      "fr-FR",
      '<!DOCTYPE html>\n<html lang="fr-FR"><head></head></html>',
    ],
    ["<html><body>Hi</body></html>", "ar", '<html lang="ar" dir="rtl"><body>Hi</body></html>'],
    ["<HTML LANG=en DIR=rtl>", "de", '<HTML LANG="de" DIR="ltr">'],
    [
      '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="en" lang="en">',
      "he-IL",
      '<html xmlns="http://www.w3.org/1999/xhtml" xml:lang="he-IL" lang="he-IL" dir="rtl">',
    ],
    ["<p>Hello</p>", "fr", "<p>Hello</p>"],
    ['<htmlx><html lang="en">', "fr", '<htmlx><html lang="fr">'],
  ])("marks %j as %s", (html, locale, expected) => {
    expect(setHtmlDocumentLanguage(html, locale)).toBe(expected);
  });
});
