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

const MESSAGE =
  "A file's icon says what kind of file it is. Use FileKindIcon from @/components/ui/file-kind-icon, or FileLabel for one file with its name and folder.";

/** Phosphor's plain file, and its icons for formats, which have no color. */
const FILE_ICON =
  /^(?:ProjectFiles|File(?:Text|Code|Html|Css|Js|Ts|Md|Csv|Xls|Doc|Pdf|Ppt|Image|Video|Txt)?)Icon$/;
/** Names that hold a file's name or path, such as `sourcePath` or `file.filename`. */
const FILE_NAME = /^(?:path|file_?name)$|(?:Path|File[nN]ame)$/;
/** Props and keys whose value people see. */
const SHOWN = /^(?:label|name|title|value)$/;
/** What has a `name` that is a file's name: `file.name`, `selectedFile.name`, `node.name`. */
const FILE_LIKE = /^(?:file|node)$|File$/;

type Node = { type: string; [key: string]: unknown };

const nameOf = (node: Node) => (node.type === "Identifier" ? (node.name as string) : null);

/** Whether an expression shows a file's name or path, whole or in part. */
function showsFileName(node: Node | null | undefined): boolean {
  switch (node?.type) {
    case "Identifier":
      return FILE_NAME.test(node.name as string);
    case "MemberExpression": {
      const object = node.object as Node;
      const property = nameOf(node.property as Node) ?? "";
      if (FILE_NAME.test(property)) return true;
      const owner = nameOf(object.type === "MemberExpression" ? (object.property as Node) : object);
      return property === "name" && FILE_LIKE.test(owner ?? "");
    }
    // `path.split("/").at(-1)` still shows the file.
    case "CallExpression": {
      const callee = node.callee as Node;
      return callee.type === "MemberExpression" && showsFileName(callee.object as Node);
    }
    case "ConditionalExpression":
      return showsFileName(node.consequent as Node) || showsFileName(node.alternate as Node);
    case "LogicalExpression":
      return showsFileName(node.left as Node) || showsFileName(node.right as Node);
    case "ChainExpression":
    case "TSNonNullExpression":
    case "JSXExpressionContainer":
      return showsFileName(node.expression as Node);
    case "JSXElement":
    case "JSXFragment":
      return (node.children as Node[]).some(showsFileName);
    default:
      return false;
  }
}

/** Where the icon stands, past `isFolder ? <FolderIcon /> : <FileIcon />`. */
function placeOf(element: Node): Node {
  let place = element.parent as Node;
  while (
    place.type === "ConditionalExpression" ||
    place.type === "LogicalExpression" ||
    place.type === "JSXExpressionContainer"
  ) {
    place = place.parent as Node;
  }
  return place;
}

export default defineRule({
  meta: {
    type: "problem",
    docs: { description: "The icon beside a file's name is FileKindIcon." },
  },
  create(context) {
    return {
      JSXElement(node) {
        const { name } = node.openingElement;
        if (name.type !== "JSXIdentifier" || !FILE_ICON.test(name.name)) return;
        const place = placeOf(node as unknown as Node);
        let names: (Node | null | undefined)[] = [];
        if (place.type === "JSXElement" || place.type === "JSXFragment") {
          names = place.children as Node[];
        } else if (place.type === "JSXAttribute") {
          // `icon={<FileIcon />}` on a component that shows the file in another prop or inside.
          const owner = place.parent as Node;
          names = [
            ...(owner.attributes as Node[])
              .filter(({ name: prop }) => SHOWN.test((prop as { name?: string })?.name ?? ""))
              .map((attribute) => attribute.value as Node | null),
            owner.parent as Node,
          ];
        } else if (place.type === "Property") {
          // `{ icon: <FileIcon />, label: file.path }`
          names = ((place.parent as Node).properties as Node[])
            .filter(({ key }) => SHOWN.test(key ? (nameOf(key as Node) ?? "") : ""))
            .map((property) => property.value as Node);
        }
        if (names.some(showsFileName)) context.report({ node, message: MESSAGE });
      },
    };
  },
});
