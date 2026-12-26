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
import { defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

import { elementName } from "../jsx.ts";

const DIALOG =
  "This dialog starts AI work without saying what it costs. Give it `aiCost`, from useJobModel or useAiActionCost.";
const BUTTON =
  "This button starts AI work without saying what it costs. Put an AiCostLine from @/components/ui/ai-cost beside it, or useSmallAiCost with aiCostHint in its tooltip for a small action. If it only opens something or uses no AI credit, turn the rule off here and say so.";

/** What people press to start something. */
const PRESSED = /(Button|MenuItem|SelectionBarAction)$/;

/** Files that show a cost import it from one of these. */
const COST_PARTS = /(^|\/)(ai-cost|small-ai-costs|small-ai-action-label|use-ai-action-cost)$/;

function hasAttribute(element: ESTree.JSXElement, name: string) {
  return element.openingElement.attributes.some(
    (attribute) =>
      // A spread may hold it.
      attribute.type === "JSXSpreadAttribute" || attribute.name.name === name,
  );
}

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "A button with the unicorn, which stands for AI, says what the work costs.",
    },
  },
  create(context) {
    let showsCost = false;
    const buttons: ESTree.JSXElement[] = [];
    return {
      ImportDeclaration(node) {
        if (COST_PARTS.test(node.source.value)) showsCost = true;
      },
      JSXElement(node) {
        if (elementName(node) !== "UnicornIcon") return;
        let inSubmitIcon = false;
        for (let parent: ESTree.Node | null = node.parent; parent; parent = parent.parent) {
          if (parent.type === "JSXAttribute") {
            // Something shown in another part of a button, such as its menu, is not its icon.
            if (parent.name.name === "submitIcon") inSubmitIcon = true;
            else if (parent.name.name !== "icon" && parent.name.name !== "hint") return;
          }
          if (parent.type !== "JSXElement") continue;
          if (inSubmitIcon) {
            if (!hasAttribute(parent, "aiCost")) context.report({ node, message: DIALOG });
            return;
          }
          if (PRESSED.test(elementName(parent) ?? "")) {
            buttons.push(node);
            return;
          }
        }
      },
      "Program:exit"() {
        if (showsCost) return;
        for (const node of buttons) context.report({ node, message: BUTTON });
      },
    };
  },
});
