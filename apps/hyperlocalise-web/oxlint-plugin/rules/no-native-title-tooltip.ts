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

const INTRINSIC_ELEMENT_PATTERN = /^[a-z]/u;

// On these elements the title attribute names the embedded content for
// accessibility (and does not reliably produce a hover tooltip), so the styled
// Tooltip component is not a drop-in replacement.
const TITLE_IS_AN_ACCESSIBLE_NAME = new Set(["embed", "frame", "iframe", "math", "object"]);

// Our components that hand `title` on to their element. Ones that show a `title` as text, such as
// SettingsSection, don't belong here.
const PASSES_TITLE_ON = new Set([
  "Avatar",
  "AvatarGroup",
  "Badge",
  "Box",
  "BreadcrumbLink",
  "BreadcrumbPage",
  "Button",
  "Column",
  "ComboboxChip",
  "CopyButton",
  "DropdownMenuItem",
  "DropdownMenuRadioItem",
  "ItemTitle",
  "Link",
  "ListItem",
  "NodeViewWrapper",
  "OrgNavLink",
  "Row",
  "Rows",
  "SegmentedControlItem",
  "TableCell",
  "TableHead",
  "TableRow",
  "Text",
  "Title",
  "TypographyP",
]);

export default defineRule({
  meta: {
    type: "problem",
    docs: {
      description:
        "Disallow the native title attribute as a tooltip, on elements and on our components that pass it on; use the styled Tooltip component.",
    },
  },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier") return;
        const { name } = node.name;
        if (!INTRINSIC_ELEMENT_PATTERN.test(name) && !PASSES_TITLE_ON.has(name)) return;
        if (TITLE_IS_AN_ACCESSIBLE_NAME.has(name)) return;

        for (const attribute of node.attributes) {
          if (attribute.type !== "JSXAttribute") continue;
          if (attribute.name.type !== "JSXIdentifier") continue;
          if (attribute.name.name !== "title") continue;

          context.report({
            node: attribute,
            message:
              "Do not use the native title attribute as a tooltip. Use Tooltip + TooltipTrigger + TooltipContent from components/ui/tooltip.",
          });
        }
      },
    };
  },
});
