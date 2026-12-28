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
import { defineRule, type ESTree } from "@oxlint/plugins";

const MESSAGE =
  "A page of the app opens in the same tab. Only another website gets a new one. If people would lose unfinished work, keep the new tab and say so in a comment that turns this rule off.";

/** Links that only lead to pages of the app. */
const APP_LINKS = new Set(["Link", "OrgNavLink"]);
/** Names such as `contentEditorHref` and `buildProjectPath`, which are for pages of the app. */
const APP_ADDRESS = /^build[A-Z]\w*(?:Path|Href)$|[eE]ditorHref$/;

function attributeValue(node: ESTree.JSXOpeningElement, name: string) {
  for (const attribute of node.attributes) {
    if (attribute.type !== "JSXAttribute" || attribute.name.name !== name) continue;
    const { value } = attribute;
    return value?.type === "JSXExpressionContainer" ? value.expression : value;
  }
  return undefined;
}

function isAppAddress(value: ESTree.Node | null | undefined): boolean {
  switch (value?.type) {
    case "Literal":
      return typeof value.value === "string" && /^\/(?!\/)/.test(value.value);
    case "TemplateLiteral":
      return (
        /^\/(?!\/)/.test(value.quasis[0]?.value.raw ?? "") || isAppAddress(value.expressions[0])
      );
    case "Identifier":
      return APP_ADDRESS.test(value.name);
    case "MemberExpression":
      return isAppAddress(value.property);
    case "CallExpression":
      return isAppAddress(value.callee);
    default:
      return false;
  }
}

/** Reports a page of the app that opens in a new tab, where the way back is lost. */
export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Require pages of the app to open in the same tab." },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        const target = attributeValue(node, "target");
        if (target?.type !== "Literal" || target.value !== "_blank") return;
        const isAppLink = node.name.type === "JSXIdentifier" && APP_LINKS.has(node.name.name);
        const href = attributeValue(node, "href");
        const isWebsite =
          href?.type === "Literal" &&
          /^https?:/.test(typeof href.value === "string" ? href.value : "");
        if ((isAppLink && !isWebsite) || isAppAddress(href)) {
          context.report({ node, message: MESSAGE });
        }
      },
    };
  },
});
