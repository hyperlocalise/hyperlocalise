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
/**
 * Prepares what the repository agent found for a query comment. The text comes from a model that
 * has read code and customer text, and everyone who can open the query reads it, so the comment
 * keeps file names but drops quoted code, images, links and mentions.
 */
import { remark } from "remark";
import remarkGfm from "remark-gfm";

const MARKDOWN = remark().use(remarkGfm).data("settings", { bullet: "-" });

type RootContent = ReturnType<typeof MARKDOWN.parse>["children"][number];

/** An address in plain text, which some readers turn into a link. */
const BARE_ADDRESS = /(?:https?:\/\/|mailto:|mention:)\S+/gi;
/** A `<` that opens a tag. */
const TAG_START = /<(?=[a-z/!?])/gi;

/** A file path with an optional line or line range, such as `src/cart/basket.tsx:12-18`. */
const FILE_REFERENCE = /^[\w@.()[\]/ -]+\.\w{1,10}(?::\d+(?:-\d+)?)?$/;
/** A key, a component name or an ICU placeholder: a single word with no code around it. */
const SINGLE_NAME = /^\{?[\w.$:/-]+\}?$/;

function plainInlineCode(code: string, sourceText: string | null): string | null {
  const text = code.trim();
  if (FILE_REFERENCE.test(text) || SINGLE_NAME.test(text)) {
    return text;
  }
  // The string itself is on the query already.
  if (sourceText?.includes(text)) {
    return text;
  }
  return /[A-Za-z_$][\w$]*/.exec(text)?.[0] ?? null;
}

/** What stays of a node: itself, its children in its place, or nothing. */
function keptNodes(node: RootContent, sourceText: string | null): RootContent[] {
  switch (node.type) {
    case "code":
    case "html":
    case "definition":
    case "footnoteDefinition":
    case "footnoteReference":
      return [];
    case "image":
    case "imageReference":
      return node.alt ? [{ type: "text", value: node.alt }] : [];
    case "inlineCode": {
      const value = plainInlineCode(node.value, sourceText);
      return value === null ? [] : [{ type: "inlineCode", value }];
    }
    case "link":
    case "linkReference":
      return keptChildren(node.children, sourceText);
    default: {
      if (!("children" in node)) {
        return [node];
      }
      const children = keptChildren(node.children, sourceText);
      // An empty table cell holds its column's place.
      return children.length > 0 || node.type === "tableCell"
        ? [{ ...node, children } as RootContent]
        : [];
    }
  }
}

function keptChildren(children: readonly RootContent[], sourceText: string | null): RootContent[] {
  const kept: RootContent[] = [];
  for (const node of children.flatMap((child) => keptNodes(child, sourceText))) {
    const last = kept.at(-1);
    // Joined, so that what stood on both sides of a removed tag is read as one text below.
    if (node.type === "text" && last?.type === "text") {
      last.value += node.value;
    } else {
      kept.push(node.type === "text" ? { ...node } : node);
    }
  }
  for (const node of kept) {
    if (node.type === "text") {
      node.value = node.value.replace(BARE_ADDRESS, "").replace(TAG_START, "");
    }
  }
  return kept;
}

export function formatAgentReplyBody(summary: string, sourceText: string | null): string {
  const root = MARKDOWN.parse(summary);
  return MARKDOWN.stringify({
    type: "root",
    children: keptChildren(root.children, sourceText),
  }).trim();
}
