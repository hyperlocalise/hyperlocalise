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

import { classNamesOf } from "../class-names.ts";
import { elementName } from "../jsx.ts";

const SIZE_MESSAGE =
  "Icons have four sizes: size-3.5 beside 12px text, size-4 beside 14px and 16px text, size-5 in side rails and beside page titles, and size-6 on empty screens. size-icon fits text of any size.";
const CONTROL_MESSAGE =
  "Leave out the size: the control sets it, 14px beside 12px text and 16px beside larger text.";

/** 14, 16, 20 and 24px. `size-icon` picks 14 or 16px from the font size. */
const CLASS_SIZES = new Set(["icon", "3.5", "4", "5", "6"]);
const PIXEL_SIZES = new Set([14, 16, 20, 24]);

const ICON = /Icon$/;
/** These have named sizes of their own, or are pictures. */
const NOT_A_GLYPH = /^(?:FileKind|FileProgress|Project)Icon$/;
/** A share of the element around it, such as `size-[70%]`, is left out. */
const SIZE_CLASS = /^size-(?!\[\d+%\])(\S+)$/;
/** `[&_svg]:size-3`, which sizes the icons inside an element. */
const INNER_ICON_SIZE_CLASS = /svg[^\s]*\]:size-([^\s!]+)$/;

/** Controls that size the icons inside them to fit their text. */
const CONTROLS = new Set([
  "Button",
  "CommandItem",
  "DropdownMenuCheckboxItem",
  "DropdownMenuItem",
  "DropdownMenuRadioItem",
  "DropdownMenuSubTrigger",
  "InputGroupButton",
  "SelectItem",
  "TabsTrigger",
]);

type Attribute = ESTree.JSXOpeningElement["attributes"][number];

function attributeValue(attributes: Attribute[], name: string) {
  for (const attribute of attributes) {
    if (attribute.type === "JSXAttribute" && attribute.name.name === name) return attribute.value;
  }
  return undefined;
}

/** The control an element is, also for `<TooltipTrigger render={<Button />}>`. */
function isControl(element: ESTree.JSXElement) {
  if (CONTROLS.has(elementName(element) ?? "")) return true;
  const rendered = attributeValue(element.openingElement.attributes, "render");
  return (
    rendered?.type === "JSXExpressionContainer" &&
    rendered.expression.type === "JSXElement" &&
    CONTROLS.has(elementName(rendered.expression) ?? "")
  );
}

/** The element an icon stands in, past `isOpen ? <A /> : <B />` and fragments. */
function parentElement(node: ESTree.Node): ESTree.JSXElement | undefined {
  let parent = node.parent;
  while (
    parent?.type === "ConditionalExpression" ||
    parent?.type === "LogicalExpression" ||
    parent?.type === "JSXExpressionContainer" ||
    parent?.type === "JSXFragment"
  ) {
    parent = parent.parent;
  }
  return parent?.type === "JSXElement" ? parent : undefined;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "Icons are 14, 16, 20 or 24px, after the text beside them." },
  },
  create(context) {
    return {
      JSXElement(node) {
        const classNames = [...classNamesOf(node).possible];
        const innerSizes = classNames.flatMap(
          (name) => INNER_ICON_SIZE_CLASS.exec(name)?.[1] ?? [],
        );
        if (innerSizes.some((size) => !CLASS_SIZES.has(size))) {
          context.report({ node: node.openingElement, message: SIZE_MESSAGE });
        }

        const name = elementName(node);
        if (!name || !ICON.test(name) || NOT_A_GLYPH.test(name)) return;
        const sizes = classNames.flatMap((className) => SIZE_CLASS.exec(className)?.[1] ?? []);
        const sizeProp = attributeValue(node.openingElement.attributes, "size");
        const pixels =
          sizeProp?.type === "JSXExpressionContainer" &&
          sizeProp.expression.type === "Literal" &&
          typeof sizeProp.expression.value === "number"
            ? sizeProp.expression.value
            : undefined;

        if (
          sizes.some((size) => !CLASS_SIZES.has(size)) ||
          (pixels !== undefined && !PIXEL_SIZES.has(pixels))
        ) {
          context.report({ node, message: SIZE_MESSAGE });
          return;
        }
        if (sizes.length === 0 && pixels === undefined) return;
        const parent = parentElement(node);
        if (parent && isControl(parent)) context.report({ node, message: CONTROL_MESSAGE });
      },
    };
  },
});
