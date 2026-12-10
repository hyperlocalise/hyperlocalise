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

import { ooxmlFormatKey } from "./ooxml-format-key";
import { OoxmlParagraph } from "./ooxml-paragraph";
import type { OoxmlNode } from "./ooxml-tree";

// Mirrors internal/i18n/translationfileparser/ooxml_format_key_test.go.
describe("ooxmlFormatKey", () => {
  it.each([
    ["no properties", "", "<w:rPr></w:rPr>"],
    ["proofing language only", "", '<w:rPr><w:lang w:val="en-GB" w:eastAsia="zh-CN"/></w:rPr>'],
    ["no proof", "<w:rPr><w:b/></w:rPr>", "<w:rPr><w:b/><w:noProof/></w:rPr>"],
    ["font hint", "<w:rPr><w:b/></w:rPr>", '<w:rPr><w:rFonts w:hint="eastAsia"/><w:b/></w:rPr>'],
    ["kerning", "<w:rPr><w:b/></w:rPr>", '<w:rPr><w:b/><w:kern w:val="2"/></w:rPr>'],
    [
      "tracked formatting change",
      "<w:rPr><w:b/></w:rPr>",
      '<w:rPr><w:b/><w:rPrChange w:id="1" w:author="A"><w:rPr/></w:rPrChange></w:rPr>',
    ],
    ["element order", "<w:rPr><w:i/><w:b/></w:rPr>", "<w:rPr><w:b/><w:i/></w:rPr>"],
    [
      "attribute order",
      '<w:rPr><w:rFonts w:ascii="Arial" w:hAnsi="Arial"/></w:rPr>',
      '<w:rPr><w:rFonts w:hAnsi="Arial" w:ascii="Arial"/></w:rPr>',
    ],
    [
      "slide language and spell state",
      '<a:rPr b="1"/>',
      '<a:rPr lang="en-US" altLang="zh-CN" b="1" dirty="0" err="1" noProof="1" smtClean="0"/>',
    ],
    ["slide language only", "", '<a:rPr lang="en-US"/>'],
  ])("ignores %s", (_name, a, b) => {
    expect(ooxmlFormatKey(a)).toBe(ooxmlFormatKey(b));
  });

  it.each([
    ["bold", "", "<w:rPr><w:b/></w:rPr>"],
    ["bold and italic", "<w:rPr><w:b/></w:rPr>", "<w:rPr><w:i/></w:rPr>"],
    ["bold turned off", "<w:rPr><w:b/></w:rPr>", '<w:rPr><w:b w:val="0"/></w:rPr>'],
    ["colour", "<w:rPr><w:b/></w:rPr>", '<w:rPr><w:b/><w:color w:val="C00000"/></w:rPr>'],
    [
      "font",
      '<w:rPr><w:rFonts w:ascii="Arial"/></w:rPr>',
      '<w:rPr><w:rFonts w:ascii="Calibri"/></w:rPr>',
    ],
    [
      "east asian font",
      '<w:rPr><w:rFonts w:eastAsia="SimSun"/></w:rPr>',
      '<w:rPr><w:rFonts w:eastAsia="Microsoft YaHei"/></w:rPr>',
    ],
    [
      "complex script size",
      '<w:rPr><w:szCs w:val="20"/></w:rPr>',
      '<w:rPr><w:szCs w:val="28"/></w:rPr>',
    ],
    [
      "character style",
      '<w:rPr><w:rStyle w:val="Strong"/></w:rPr>',
      '<w:rPr><w:rStyle w:val="Emphasis"/></w:rPr>',
    ],
    ["slide bold", '<a:rPr lang="en-US"/>', '<a:rPr lang="en-US" b="1"/>'],
    [
      "slide fill",
      '<a:rPr><a:solidFill><a:srgbClr val="FF0000"/></a:solidFill></a:rPr>',
      '<a:rPr><a:solidFill><a:srgbClr val="0000FF"/></a:solidFill></a:rPr>',
    ],
  ])("keeps %s", (_name, a, b) => {
    expect(ooxmlFormatKey(a)).not.toBe(ooxmlFormatKey(b));
  });

  it("falls back to the markup when it cannot read it", () => {
    expect(ooxmlFormatKey("<w:rPr><w:b/>")).toBe("<w:rPr><w:b/>");
  });
});

describe("OoxmlParagraph spans", () => {
  const node = {} as OoxmlNode;

  it("adds no tags for runs that differ only in invisible properties", () => {
    const paragraph = new OoxmlParagraph(node, 0);
    paragraph.addText("Banks may take up to ", "", null, false);
    paragraph.addText("3", "<w:rPr><w:noProof/></w:rPr>", null, false);
    paragraph.addText(" working days.", '<w:rPr><w:lang w:val="en-GB"/></w:rPr>', null, false);
    expect(paragraph.segment()).toBe("Banks may take up to 3 working days.");
  });

  it("keeps a tag for visibly different formatting and writes the first run's markup", () => {
    const paragraph = new OoxmlParagraph(node, 0);
    paragraph.addText("Proof", '<w:rPr><w:b/><w:lang w:val="en-GB"/></w:rPr>', null, false);
    paragraph.addText(" of payment:", "<w:rPr><w:b/></w:rPr>", null, false);
    paragraph.addText(" a screenshot or receipt.", "", null, false);
    const { groups } = paragraph.spans();
    expect(groups).toHaveLength(1);
    expect(groups[0]!.text).toBe("Proof of payment:");
    expect(groups[0]!.props).toBe('<w:rPr><w:b/><w:lang w:val="en-GB"/></w:rPr>');
  });
});
