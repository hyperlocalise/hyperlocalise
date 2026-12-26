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
import { setXmlTagAttr } from "@/lib/translation/ooxml/ooxml-language";

/** The document's `<html>` start tag; a doctype or comment before it is skipped. */
const HTML_START_TAG = /<html(?=[\s>/])[^>]*>/i;

/**
 * Marks a translated HTML page as written in `locale`: `lang` (and `xml:lang`, when the page
 * has one) on its `<html>` element, and `dir="rtl"` for a right-to-left language. A page that
 * set a direction and is translated into a left-to-right language gets `dir="ltr"`. A fragment
 * with no `<html>` element is returned as is.
 */
export function setHtmlDocumentLanguage(html: string, locale: string): string {
  const tag = locale.trim().replaceAll("_", "-");
  if (tag === "") return html;
  return html.replace(HTML_START_TAG, (start) => {
    // Attribute names in HTML are not case-sensitive; write them as the page spells them.
    let updated = setHtmlAttr(start, "lang", tag);
    if (/\sxml:lang\s*=/i.test(updated)) updated = setHtmlAttr(updated, "xml:lang", tag);
    if (isRtlLocale(tag)) return setHtmlAttr(updated, "dir", "rtl");
    return /\sdir\s*=/i.test(updated) ? setHtmlAttr(updated, "dir", "ltr") : updated;
  });
}

function setHtmlAttr(start: string, name: string, value: string): string {
  const spelled = new RegExp(`\\s(${name.replace(":", "\\:")})\\s*=`, "i").exec(start)?.[1];
  // An unquoted value (lang=en) is quoted, so it can be replaced like a quoted one.
  const quoted = spelled
    ? start.replace(
        new RegExp(`(\\s${spelled}\\s*=\\s*)([^\\s"'>]+)`),
        (_match, prefix: string, bare: string) => `${prefix}"${bare}"`,
      )
    : start;
  return setXmlTagAttr(quoted, spelled ?? name, value);
}
