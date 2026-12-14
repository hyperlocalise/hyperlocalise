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
import { isRtlLocale } from "@/lib/i18n/locales";
import { isErr, ok, type Result } from "@/lib/primitives/result/results";

import { ooxmlPartNames, readOoxmlPart, type OoxmlError, type OoxmlPackage } from "./ooxml-tree";

/**
 * Marks a translated Word or PowerPoint file as written in the target language: proofing tools
 * and fonts follow the language set on its text, and a right-to-left language (Arabic, Hebrew,
 * Persian, Urdu) reads right to left. Without this a translated file still says it is in the
 * source language.
 */

const DOCX_LANGUAGE_PART = /^word\/[^/]+\.xml$/;
const DOCX_STYLES_PART = "word/styles.xml";
const PPTX_LANGUAGE_PART =
  /^ppt\/(?:presentation|slides\/slide\d+|slideLayouts\/slideLayout\d+|slideMasters\/slideMaster\d+|notesSlides\/notesSlide\d+)\.xml$/;
const PPTX_DIRECTION_PART = /^ppt\/(?:slides\/slide\d+|notesSlides\/notesSlide\d+)\.xml$/;

/** The locale as Office spells a language: `fr-FR`, never `fr_FR`. */
function officeLanguageTag(locale: string): string {
  return locale.trim().replaceAll("_", "-");
}

function escapeXmlAttr(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Sets an attribute on one start or empty-element tag, adding it when the tag has none. */
export function setXmlTagAttr(tag: string, name: string, value: string): string {
  const escaped = escapeXmlAttr(value);
  const existing = new RegExp(`(\\s${escapeRegExp(name)}\\s*=\\s*)(?:"[^"]*"|'[^']*')`);
  if (existing.test(tag)) {
    return tag.replace(existing, (_match, prefix: string) => `${prefix}"${escaped}"`);
  }
  return tag.replace(/\s*(\/?)>$/, (_match, slash: string) => ` ${name}="${escaped}"${slash}>`);
}

/**
 * Inserts `snippet` into the inner XML of an element before the first child named in `before`
 * (schema order), or at its end.
 */
function insertInOrder(inner: string, before: readonly string[], snippet: string): string {
  let at = inner.length;
  for (const name of before) {
    const index = inner.search(new RegExp(`<${escapeRegExp(name)}[\\s/>]`));
    if (index >= 0 && index < at) at = index;
  }
  return inner.slice(0, at) + snippet + inner.slice(at);
}

/** Children of `w:rPr` that follow `w:rtl` / `w:lang` in the schema. */
const RPR_AFTER_RTL = ["w:cs", "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath"];
const RPR_AFTER_LANG = ["w:eastAsianLayout", "w:specVanish", "w:oMath"];
/** Children of `w:pPr` that follow `w:bidi` in the schema. */
const PPR_AFTER_BIDI = [
  "w:adjustRightInd",
  "w:snapToGrid",
  "w:spacing",
  "w:ind",
  "w:contextualSpacing",
  "w:mirrorIndents",
  "w:suppressOverlap",
  "w:jc",
  "w:textDirection",
  "w:textAlignment",
  "w:textboxTightWrap",
  "w:outlineLvl",
  "w:divId",
  "w:cnfStyle",
  "w:rPr",
  "w:sectPr",
  "w:pPrChange",
];

/** The language attribute Word reads for the target: `w:bidi` for right-to-left scripts. */
function docxLanguageAttr(rtl: boolean) {
  return rtl ? "w:bidi" : "w:val";
}

/** Sets the language on every `w:lang` of a Word part. */
export function setDocxPartLanguage(xml: string, locale: string): string {
  const tag = officeLanguageTag(locale);
  const attr = docxLanguageAttr(isRtlLocale(tag));
  return xml.replace(/<w:lang\b[^>]*>/g, (element) => setXmlTagAttr(element, attr, tag));
}

/** Replaces the inner XML of the first `<name>…</name>` in `xml`; null when there is none. */
function withElementInner(
  xml: string,
  name: string,
  update: (inner: string) => string,
): string | null {
  const open = new RegExp(`<${escapeRegExp(name)}(?:\\s[^>]*)?(/?)>`);
  const match = open.exec(xml);
  if (!match) return null;
  const start = match.index + match[0].length;
  if (match[1] === "/") {
    // An empty element: give it content.
    const opened = match[0].replace(/\s*\/>$/, ">");
    return xml.slice(0, match.index) + opened + update("") + `</${name}>` + xml.slice(start);
  }
  const close = xml.indexOf(`</${name}>`, start);
  if (close < 0) return null;
  return xml.slice(0, start) + update(xml.slice(start, close)) + xml.slice(close);
}

/**
 * Sets the document's default language in `word/styles.xml` (`w:docDefaults`), and for a
 * right-to-left language its default paragraph and run direction, so text with no language or
 * direction of its own takes the target's.
 */
export function setDocxStylesLanguage(xml: string, locale: string): string {
  const tag = officeLanguageTag(locale);
  const rtl = isRtlLocale(tag);
  const langAttr = docxLanguageAttr(rtl);
  let styles = setDocxPartLanguage(xml, tag);
  if (!/<w:docDefaults[\s/>]/.test(styles)) {
    const opened = /<w:styles(?:\s[^>]*)?>/.exec(styles);
    if (!opened) return styles;
    const at = opened.index + opened[0].length;
    styles = `${styles.slice(0, at)}<w:docDefaults></w:docDefaults>${styles.slice(at)}`;
  }
  const withRunDefaults = withElementInner(styles, "w:docDefaults", (defaults) => {
    let inner = /<w:rPrDefault[\s/>]/.test(defaults)
      ? defaults
      : `<w:rPrDefault><w:rPr></w:rPr></w:rPrDefault>${defaults}`;
    inner =
      withElementInner(inner, "w:rPrDefault", (runDefault) =>
        /<w:rPr[\s/>]/.test(runDefault) ? runDefault : `<w:rPr></w:rPr>${runDefault}`,
      ) ?? inner;
    inner =
      withElementInner(inner, "w:rPr", (runProps) => {
        let props = runProps;
        if (rtl && !/<w:rtl[\s/>]/.test(props)) {
          props = insertInOrder(props, RPR_AFTER_RTL, "<w:rtl/>");
        }
        if (!/<w:lang[\s/>]/.test(props)) {
          props = insertInOrder(
            props,
            RPR_AFTER_LANG,
            `<w:lang ${langAttr}="${escapeXmlAttr(tag)}"/>`,
          );
        }
        return props;
      }) ?? inner;
    if (!rtl) return inner;
    if (!/<w:pPrDefault[\s/>]/.test(inner)) {
      inner = `${inner}<w:pPrDefault><w:pPr></w:pPr></w:pPrDefault>`;
    }
    inner =
      withElementInner(inner, "w:pPrDefault", (paragraphDefault) =>
        /<w:pPr[\s/>]/.test(paragraphDefault)
          ? paragraphDefault
          : `<w:pPr></w:pPr>${paragraphDefault}`,
      ) ?? inner;
    return (
      withElementInner(inner, "w:pPr", (paragraphProps) =>
        /<w:bidi[\s/>]/.test(paragraphProps)
          ? paragraphProps
          : insertInOrder(paragraphProps, PPR_AFTER_BIDI, "<w:bidi/>"),
      ) ?? inner
    );
  });
  return withRunDefaults ?? styles;
}

/** Sets the language on every run property of a PowerPoint part (`lang` on `a:rPr` and kin). */
export function setPptxPartLanguage(xml: string, locale: string): string {
  const tag = officeLanguageTag(locale);
  return xml.replace(/<a:(?:rPr|endParaRPr|defRPr)\b[^>]*>/g, (element) =>
    setXmlTagAttr(element, "lang", tag),
  );
}

/** Makes every paragraph of a PowerPoint slide read right to left (`rtl="1"` on `a:pPr`). */
export function setPptxPartRightToLeft(xml: string): string {
  return xml
    .replace(/<a:pPr\b[^>]*>/g, (element) => setXmlTagAttr(element, "rtl", "1"))
    .replace(/<a:p>(?!<a:pPr[\s/>])/g, '<a:p><a:pPr rtl="1"/>');
}

/**
 * Adds to `replacements` the parts of `pkg` that need the target language, reading each from
 * `replacements` when the translation already rewrote it.
 */
export async function setOoxmlPackageLanguage(
  pkg: OoxmlPackage,
  replacements: Map<string, string>,
  targetLocale: string,
): Promise<Result<void, OoxmlError>> {
  const locale = officeLanguageTag(targetLocale);
  if (locale === "") return ok(undefined);
  const rtl = isRtlLocale(locale);
  for (const name of ooxmlPartNames(pkg)) {
    let update: ((xml: string) => string) | null = null;
    if (pkg.format === "docx" && DOCX_LANGUAGE_PART.test(name)) {
      update =
        name === DOCX_STYLES_PART
          ? (xml) => setDocxStylesLanguage(xml, locale)
          : (xml) => setDocxPartLanguage(xml, locale);
    } else if (pkg.format === "pptx" && PPTX_LANGUAGE_PART.test(name)) {
      const direction = rtl && PPTX_DIRECTION_PART.test(name);
      update = (xml) => {
        const withLanguage = setPptxPartLanguage(xml, locale);
        return direction ? setPptxPartRightToLeft(withLanguage) : withLanguage;
      };
    }
    if (!update) continue;
    let content = replacements.get(name);
    if (content === undefined) {
      const read = await readOoxmlPart(pkg, name);
      if (isErr(read)) return read;
      if (read.value === null) continue;
      content = read.value;
    }
    const updated = update(content);
    if (updated !== content) replacements.set(name, updated);
  }
  return ok(undefined);
}
