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
import type JSZip from "jszip";

const WORKBOOK_PART_FALLBACK = "xl/workbook.xml";
const ROOT_RELS_PART = "_rels/.rels";
const OFFICE_DOCUMENT_RELATIONSHIP_SUFFIX = "/officeDocument";
export const ATTRIBUTE_BODY = String.raw`(?:"[^"]*"|'[^']*'|[^>"'])*?`;
const XML_ENTITY_PATTERN = /&(?:#(\d+)|#x([0-9a-fA-F]+)|(amp|lt|gt|quot|apos));/g;
const XML_NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
};
// oxlint-disable-next-line no-control-regex
const INVALID_XML_CHAR_PATTERN = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g;
/** ST_Xstring decodes `_xHHHH_`; a literal match must escape its leading underscore. */
const XSTRING_ESCAPE_PATTERN = /_(x[0-9A-Fa-f]{4}_)/g;

export function attributeValue(attributes: string, name: string): string | null {
  const pattern = new RegExp(String.raw`(?:^|\s)${name}\s*=\s*(?:"([^"]*)"|'([^']*)')`);
  const match = pattern.exec(attributes);
  return match ? decodeXmlEntities(match[1] ?? match[2] ?? "") : null;
}

export function decodeXmlEntities(value: string): string {
  return value.replace(XML_ENTITY_PATTERN, (match, decimal, hex, named) => {
    if (decimal) return String.fromCodePoint(Number.parseInt(decimal, 10));
    if (hex) return String.fromCodePoint(Number.parseInt(hex, 16));
    return XML_NAMED_ENTITIES[named] ?? match;
  });
}

export function escapeXmlText(value: string): string {
  return escapeXmlCharacters(
    value.replace(INVALID_XML_CHAR_PATTERN, "").replace(XSTRING_ESCAPE_PATTERN, "_x005F_$1"),
  );
}

/** {@link escapeXmlText} for text whose `_xHHHH_` runs are already escapes. */
export function escapeXmlCharacters(value: string): string {
  return value
    .replace(INVALID_XML_CHAR_PATTERN, "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\r/g, "&#13;");
}

function resolvePartPath(baseDirectory: string, target: string): string {
  if (target.startsWith("/")) {
    return target.slice(1);
  }
  const segments = baseDirectory ? baseDirectory.split("/") : [];
  for (const part of target.split("/")) {
    if (part === "..") segments.pop();
    else if (part && part !== ".") segments.push(part);
  }
  return segments.join("/");
}

function relationshipTargets(relsXml: string): Map<string, { target: string; type: string }> {
  const out = new Map<string, { target: string; type: string }>();
  const pattern = new RegExp(String.raw`<(?:[\w.-]+:)?Relationship\b(${ATTRIBUTE_BODY})\/?>`, "g");
  for (const match of relsXml.matchAll(pattern)) {
    const attributes = match[1] ?? "";
    const id = attributeValue(attributes, "Id");
    const target = attributeValue(attributes, "Target");
    if (id && target) {
      out.set(id, { target, type: attributeValue(attributes, "Type") ?? "" });
    }
  }
  return out;
}

/** Maps sheet names to their worksheet part paths through the workbook relationships. */
export async function worksheetPartsByName(zip: JSZip): Promise<Map<string, string>> {
  let workbookPart = WORKBOOK_PART_FALLBACK;
  const rootRels = await zip.file(ROOT_RELS_PART)?.async("string");
  if (rootRels) {
    for (const relationship of relationshipTargets(rootRels).values()) {
      if (relationship.type.endsWith(OFFICE_DOCUMENT_RELATIONSHIP_SUFFIX)) {
        workbookPart = resolvePartPath("", relationship.target);
        break;
      }
    }
  }
  const slash = workbookPart.lastIndexOf("/");
  const workbookDirectory = slash === -1 ? "" : workbookPart.slice(0, slash);
  const workbookFile = slash === -1 ? workbookPart : workbookPart.slice(slash + 1);
  const relsPart = `${workbookDirectory ? `${workbookDirectory}/` : ""}_rels/${workbookFile}.rels`;

  const [workbookXml, workbookRels] = await Promise.all([
    zip.file(workbookPart)?.async("string"),
    zip.file(relsPart)?.async("string"),
  ]);
  const parts = new Map<string, string>();
  if (!workbookXml || !workbookRels) {
    return parts;
  }
  const targets = relationshipTargets(workbookRels);
  const sheetPattern = new RegExp(String.raw`<(?:[\w.-]+:)?sheet\b(${ATTRIBUTE_BODY})\/?>`, "g");
  for (const match of workbookXml.matchAll(sheetPattern)) {
    const attributes = match[1] ?? "";
    const name = attributeValue(attributes, "name");
    const relationshipId = /(?:^|\s)[\w.-]+:id\s*=\s*(?:"([^"]*)"|'([^']*)')/.exec(attributes);
    const target = targets.get(relationshipId?.[1] ?? relationshipId?.[2] ?? "");
    if (name && target) {
      parts.set(name, resolvePartPath(workbookDirectory, target.target));
    }
  }
  return parts;
}
