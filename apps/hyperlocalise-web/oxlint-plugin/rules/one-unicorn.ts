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

const DRAWING = /(^|\/)((ai-)?unicorn\.svg$|empty-scenes\/)/;
/** The parts that draw the unicorn. Everything else uses them. */
const PARTS = /(^|\/)(unicorn-icon\/[^/]+|empty-scene|first-run|overview-greeting)\.tsx$/;

/** The card behind the connection sign, which stands in for the page that can't load. */
const SCENE_CARD = /(^|\/)showing-connection\/explaining\/connection-card\.tsx$/;

/** `text-` classes that set a color, not a size or an alignment. */
const TEXT_COLOR =
  /(^|[\s:])text-(?!(?:\d*xs|sm|base|lg|\d*xl|start|end|left|right|center|justify|wrap|nowrap|balance|pretty|ellipsis|clip)(?:$|[\s/]))/;
const IGNORED_PROPS = new Set(["color", "weight"]);

/** Parts that open over the page or hold a list of choices. */
const SMALL_PLACE =
  /^(Alert)?(Dialog|Sheet|Drawer|Popover|HoverCard|Tooltip|Combobox|Command|\w*Menu)(Content|Popup|Body|Empty)?$/;

const LOADED =
  "The unicorn has two drawings, and only its own parts load them. Use UnicornIcon up to 32px, EmptyScene on an empty page, or AgentPulse while the agent works.";
const COLORED =
  "The unicorn keeps its own colors, so this does nothing. Remove it, and put a colored icon beside the unicorn when the color has to say something.";
const IN_SMALL_PLACE =
  "The whole unicorn stands on pages, not in dialogs, sheets, menus and pickers. Say it in text here.";

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "The unicorn is drawn by its own parts, in its own colors, and its scenes stay on pages.",
    },
  },
  create(context) {
    const isPart = PARTS.test(context.filename);

    function checkText(node: ESTree.Node, text: string) {
      if (!isPart && DRAWING.test(text)) context.report({ node, message: LOADED });
      if (!TEXT_COLOR.test(text)) return;
      for (let parent: ESTree.Node | null = node.parent; parent; parent = parent.parent) {
        // Only the unicorn's own className, not the class of something around or inside it.
        if (parent.type === "JSXAttribute") {
          if (parent.name.name !== "className") return;
          const element = parent.parent;
          if (
            element.type === "JSXOpeningElement" &&
            element.name.type === "JSXIdentifier" &&
            element.name.name === "UnicornIcon"
          ) {
            context.report({ node, message: COLORED });
          }
          return;
        }
      }
    }

    return {
      Literal(node) {
        if (typeof node.value === "string") checkText(node, node.value);
      },
      TemplateElement(node) {
        checkText(node, node.value.raw);
      },
      JSXElement(node) {
        const name = elementName(node);
        if (name === "UnicornIcon") {
          for (const attribute of node.openingElement.attributes) {
            if (
              attribute.type === "JSXAttribute" &&
              attribute.name.type === "JSXIdentifier" &&
              IGNORED_PROPS.has(attribute.name.name)
            ) {
              context.report({ node: attribute, message: COLORED });
            }
          }
        }
        if (name !== "EmptyScene" || SCENE_CARD.test(context.filename)) return;
        for (let parent: ESTree.Node | null = node.parent; parent; parent = parent.parent) {
          if (parent.type === "JSXElement" && SMALL_PLACE.test(elementName(parent) ?? "")) {
            context.report({ node, message: IN_SMALL_PLACE });
            return;
          }
        }
      },
    };
  },
});
