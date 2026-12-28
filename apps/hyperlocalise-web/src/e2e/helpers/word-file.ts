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

/** One paragraph of a Word file: what it says and how it looks. */
export type WordParagraph = {
  /** Its text, with the text of the bold label it starts with. */
  text: string;
  /** The start of `text` that is bold. */
  label?: string;
  style?: "Heading1" | "Heading2";
  /** Whether it is an item of the numbered list. */
  isListItem?: boolean;
  /** Whether it holds the picture. */
  hasImage?: boolean;
};

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const WORD = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const DRAWING = "http://schemas.openxmlformats.org/drawingml/2006";
const RELATIONSHIPS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
const PACKAGE = "http://schemas.openxmlformats.org/package/2006";
const CONTENT_TYPE = "application/vnd.openxmlformats-officedocument.wordprocessingml";
const LIST_ID = 1;
const PICTURE_ID = "rId3";
/** One centimetre, in the unit of drawings. */
const PICTURE_SIZE = 360_000;
const OLE_HEADER_SIZE = 512;
/** The description of the picture in a Word file made by `wordFile`. */
export const PICTURE_DESCRIPTION = "A map";
const PICTURE = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/** Parts that say how the file looks, which a translation must leave as they are. */
const LAYOUT_PARTS = [
  "word/numbering.xml",
  "word/_rels/document.xml.rels",
  "word/media/image1.png",
];

const run = (text: string, properties = "") =>
  `<w:r>${properties}<w:t xml:space="preserve">${text}</w:t></w:r>`;

const picture = `<w:r><w:drawing><wp:inline>
<wp:extent cx="${PICTURE_SIZE}" cy="${PICTURE_SIZE}"/><wp:docPr id="1" name="Picture 1" descr="${PICTURE_DESCRIPTION}"/>
<a:graphic><a:graphicData uri="${DRAWING}/picture"><pic:pic>
<pic:nvPicPr><pic:cNvPr id="1" name="map.png"/><pic:cNvPicPr/></pic:nvPicPr>
<pic:blipFill><a:blip r:embed="${PICTURE_ID}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>
<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${PICTURE_SIZE}" cy="${PICTURE_SIZE}"/></a:xfrm>
<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>
</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>`;

function paragraphXml({ text, label = "", style, isListItem, hasImage }: WordParagraph) {
  const properties = [
    style ? `<w:pStyle w:val="${style}"/>` : "",
    isListItem ? `<w:numPr><w:ilvl w:val="0"/><w:numId w:val="${LIST_ID}"/></w:numPr>` : "",
  ].join("");
  return [
    `<w:p><w:pPr>${properties}</w:pPr>`,
    label ? run(label, "<w:rPr><w:b/></w:rPr>") : "",
    text ? run(text.slice(label.length)) : "",
    hasImage ? picture : "",
    "</w:p>",
  ].join("");
}

const styleXml = (id: string, name: string) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/></w:style>`;

/** A Word file with these paragraphs. Their texts must hold no XML characters, such as `&`. */
export async function wordFile(paragraphs: readonly WordParagraph[]) {
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `${XML}<Types xmlns="${PACKAGE}/content-types">
<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
<Default Extension="xml" ContentType="application/xml"/>
<Default Extension="png" ContentType="image/png"/>
<Override PartName="/word/document.xml" ContentType="${CONTENT_TYPE}.document.main+xml"/>
<Override PartName="/word/styles.xml" ContentType="${CONTENT_TYPE}.styles+xml"/>
<Override PartName="/word/numbering.xml" ContentType="${CONTENT_TYPE}.numbering+xml"/>
</Types>`,
  );
  zip.file(
    "_rels/.rels",
    `${XML}<Relationships xmlns="${PACKAGE}/relationships">
<Relationship Id="rId1" Type="${RELATIONSHIPS}/officeDocument" Target="word/document.xml"/>
</Relationships>`,
  );
  zip.file(
    "word/_rels/document.xml.rels",
    `${XML}<Relationships xmlns="${PACKAGE}/relationships">
<Relationship Id="rId1" Type="${RELATIONSHIPS}/styles" Target="styles.xml"/>
<Relationship Id="rId2" Type="${RELATIONSHIPS}/numbering" Target="numbering.xml"/>
<Relationship Id="${PICTURE_ID}" Type="${RELATIONSHIPS}/image" Target="media/image1.png"/>
</Relationships>`,
  );
  zip.file(
    "word/document.xml",
    `${XML}<w:document xmlns:w="${WORD}" xmlns:r="${RELATIONSHIPS}" xmlns:a="${DRAWING}/main" xmlns:wp="${DRAWING}/wordprocessingDrawing" xmlns:pic="${DRAWING}/picture"><w:body>${paragraphs.map(paragraphXml).join("")}<w:sectPr/></w:body></w:document>`,
  );
  zip.file(
    "word/styles.xml",
    `${XML}<w:styles xmlns:w="${WORD}">${styleXml("Heading1", "heading 1")}${styleXml("Heading2", "heading 2")}</w:styles>`,
  );
  zip.file(
    "word/numbering.xml",
    `${XML}<w:numbering xmlns:w="${WORD}"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="decimal"/><w:lvlText w:val="Step %1."/><w:lvlJc w:val="left"/></w:lvl></w:abstractNum><w:num w:numId="${LIST_ID}"><w:abstractNumId w:val="0"/></w:num></w:numbering>`,
  );
  zip.file("word/media/image1.png", PICTURE);
  return new Uint8Array(await zip.generateAsync({ type: "uint8array", compression: "DEFLATE" }));
}

/** The start of a Word file whose rest was lost, so that its archive does not open. */
export async function damagedWordFile() {
  const whole = await wordFile([{ text: "The rest of this file was lost." }]);
  return Buffer.from(whole.slice(0, Math.floor(whole.length / 2)));
}

/**
 * The parts of a password-protected Word file that tell what it is: Office keeps the encrypted
 * document in an OLE container, in a stream named "EncryptedPackage". There is no document in it.
 */
export function lockedWordFile() {
  return Buffer.concat([
    Buffer.from("d0cf11e0a1b11ae1", "hex"),
    Buffer.alloc(OLE_HEADER_SIZE),
    Buffer.from("EncryptedPackage", "utf16le"),
  ]);
}

/** What a screen reader reads aloud for each picture of a Word file. */
export async function readPictureDescriptions(content: Uint8Array) {
  const zip = await JSZip.loadAsync(content);
  const xml = await zip.file("word/document.xml")!.async("string");
  return [...xml.matchAll(/<wp:docPr\b[^>]* descr="([^"]*)"/g)].map(([, text]) => text);
}

/** The paragraphs of a Word file made by `wordFile`, in order, and the parts that lay it out. */
export async function readWordFile(content: Uint8Array) {
  const zip = await JSZip.loadAsync(content);
  const xml = await zip.file("word/document.xml")!.async("string");
  const textIn = (part: string) =>
    [...part.matchAll(/<w:t\b[^>]*>([^<]*)<\/w:t>/g)].map(([, text]) => text).join("");
  const paragraphs = (xml.match(/<w:p[ >][\s\S]*?<\/w:p>/g) ?? []).map((paragraph) => ({
    text: textIn(paragraph),
    bold: (paragraph.match(/<w:r>[\s\S]*?<\/w:r>/g) ?? [])
      .filter((part) => part.includes("<w:b/>"))
      .map(textIn)
      .join(""),
    style: /<w:pStyle w:val="([^"]+)"/.exec(paragraph)?.[1] ?? null,
    list: /<w:numId w:val="([^"]+)"/.exec(paragraph)?.[1] ?? null,
    image: /<a:blip r:embed="([^"]+)"/.exec(paragraph)?.[1] ?? null,
  }));
  const layout = Object.fromEntries(
    await Promise.all(
      LAYOUT_PARTS.map(async (path) => [path, await zip.file(path)?.async("base64")] as const),
    ),
  );
  return { paragraphs, layout };
}
