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
import { relative, sep } from "node:path";

import { defineRule, type ESTree } from "@oxlint/plugins";

const LAYOUT = "Row, Rows, Grid or Box from components/ui/layout";
const HEADING = "Title from components/ui/typography";
const LIST = "List and ListItem from components/ui/list";

/** What to use instead of each tag. Tags that are not here have no component that covers them yet. */
const REPLACEMENTS = new Map([
  ["article", LAYOUT],
  ["aside", LAYOUT],
  ["div", LAYOUT],
  ["footer", LAYOUT],
  ["header", LAYOUT],
  ["main", LAYOUT],
  ["nav", LAYOUT],
  ["section", LAYOUT],
  ["blockquote", "Text from components/ui/typography"],
  ["p", "Text from components/ui/typography"],
  ["span", "Text from components/ui/typography"],
  ["h1", HEADING],
  ["h2", HEADING],
  ["h3", HEADING],
  ["h4", HEADING],
  ["h5", HEADING],
  ["h6", HEADING],
  ["li", LIST],
  ["ol", LIST],
  ["ul", LIST],
]);

const DISABLED_FILE = /^\s*(?:oxlint|eslint)-disable\s[^]*\bhyperlocalise\/no-raw-html\b/u;
const DISABLED_LINE =
  /^\s*(?:oxlint|eslint)-disable-(next-)?line\s[^]*\bhyperlocalise\/no-raw-html\b/u;

/** Every piece of text written inside `node`, such as the classes in `cn("absolute", className)`. */
function writtenText(node: unknown): string[] {
  if (Array.isArray(node)) return node.flatMap(writtenText);
  if (typeof node !== "object" || node === null || !("type" in node)) return [];
  if (node.type === "Literal" && "value" in node) {
    return typeof node.value === "string" ? [node.value] : [];
  }
  if (node.type === "TemplateElement") {
    return [(node as ESTree.TemplateElement).value.cooked ?? ""];
  }
  return Object.entries(node).flatMap(([key, value]) =>
    key === "parent" ? [] : writtenText(value),
  );
}

/** Whether the element is placed on top of other content, which the layout components don't do. */
function isOverlay(node: ESTree.JSXOpeningElement) {
  return node.attributes.some(
    (attribute) =>
      attribute.type === "JSXAttribute" &&
      attribute.name.name === "className" &&
      writtenText(attribute.value)
        .flatMap((text) => text.split(/\s+/u))
        .some((className) => className === "absolute" || className === "fixed"),
  );
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Disallow new raw layout and text tags where a design system component exists.",
    },
    schema: [
      {
        type: "object",
        properties: {
          // How many raw tags each older file may keep, by its path from `root`.
          counts: { type: "object", additionalProperties: { type: "integer" } },
          root: { type: "string" },
        },
        additionalProperties: false,
      },
    ],
    defaultOptions: [{}],
  },
  create(context) {
    const options = context.options[0] as
      | { counts?: Record<string, number>; root?: string }
      | undefined;
    const path = relative(options?.root ?? context.cwd, context.filename)
      .split(sep)
      .join("/");
    const allowed = options?.counts?.[path] ?? 0;
    const elements: { node: ESTree.JSXOpeningElement; tag: string }[] = [];

    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !REPLACEMENTS.has(node.name.name)) return;
        if (!isOverlay(node)) elements.push({ node, tag: node.name.name });
      },
      "Program:exit"() {
        if (elements.length === 0) return;

        // Exceptions with a disable comment don't use up the file's count.
        const comments = context.sourceCode.getAllComments();
        const isFileDisabled = comments.some((comment) => DISABLED_FILE.test(comment.value));
        const disabledLines = new Set(
          comments.flatMap((comment) => {
            const match = DISABLED_LINE.exec(comment.value);
            if (!match) return [];
            return [comment.loc.end.line + (match[1] ? 1 : 0)];
          }),
        );
        const isDisabled = (node: ESTree.JSXOpeningElement) =>
          isFileDisabled || disabledLines.has(node.loc.start.line);
        const counted = elements.filter(({ node }) => !isDisabled(node));
        const isOverCount = counted.length > allowed;

        // Nobody can tell which tag of an older file is the new one, so the file gets one report.
        if (isOverCount && allowed > 0) {
          context.report({
            loc: { line: 1, column: 0 },
            message: `This file has ${counted.length} raw layout and text tags, and may have ${allowed}. Use a design system component for the ones you added. COMPONENTS.md says which.`,
          });
        }
        for (const { node, tag } of elements) {
          // Disabled tags are reported too, or their comment would count as unused.
          if (isDisabled(node) || (isOverCount && allowed === 0)) {
            context.report({
              node: node.name,
              message: `Use ${REPLACEMENTS.get(tag)} instead of <${tag}>.`,
            });
          }
        }
      },
    };
  },
});
