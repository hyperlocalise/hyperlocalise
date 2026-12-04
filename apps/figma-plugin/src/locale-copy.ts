import { readStampedSegmentKey, writeStampedSegmentKey } from "./segment-file";

/** Marks a page as the language copy of an original page. */
export const LOCALE_COPY_KEY = "hyperlocalise:locale-copy:v1";

export type LocaleCopyMarker = { sourcePageId: string; locale: string };

export function localeCopyPageName(sourcePageName: string, localeLabel: string): string {
  return `${sourcePageName} — ${localeLabel}`;
}

export function parseLocaleCopyMarker(raw: string): LocaleCopyMarker | null {
  if (!raw) {
    return null;
  }
  try {
    const parsed = JSON.parse(raw) as Partial<LocaleCopyMarker>;
    return typeof parsed.sourcePageId === "string" && typeof parsed.locale === "string"
      ? { sourcePageId: parsed.sourcePageId, locale: parsed.locale }
      : null;
  } catch {
    return null;
  }
}

export function isLocaleCopyPage(page: PageNode): boolean {
  return parseLocaleCopyMarker(page.getPluginData(LOCALE_COPY_KEY)) !== null;
}

function findLocaleCopy(sourcePageId: string, locale: string): PageNode | null {
  for (const node of figma.root.children) {
    if (node.type !== "PAGE") {
      continue;
    }
    const marker = parseLocaleCopyMarker(node.getPluginData(LOCALE_COPY_KEY));
    if (marker?.sourcePageId === sourcePageId && marker.locale === locale) {
      return node;
    }
  }
  return null;
}

function textNodesIn(node: SceneNode): TextNode[] {
  if (node.type === "TEXT") {
    return [node];
  }
  return "findAll" in node ? (node.findAll((child) => child.type === "TEXT") as TextNode[]) : [];
}

/** Clones keep their tree order, so stamps copy across by position as a safeguard. */
function copyStamps(original: SceneNode, clone: SceneNode) {
  const from = textNodesIn(original);
  const to = textNodesIn(clone);
  if (from.length !== to.length) {
    return;
  }
  from.forEach((node, index) => {
    const key = readStampedSegmentKey(node);
    const target = to[index];
    if (key && target) {
      writeStampedSegmentKey(target, key);
    }
  });
}

/**
 * Returns the language copy of `source`, rebuilt from the original so it always matches the
 * current design. The copy sits right after the original in the page list.
 */
export async function buildLocaleCopy(
  source: PageNode,
  locale: string,
  localeLabel: string,
): Promise<PageNode> {
  let copy = findLocaleCopy(source.id, locale);
  if (copy) {
    await copy.loadAsync();
    // Removing while iterating the live children list would skip nodes, so copy it first.
    for (const child of copy.children.slice()) {
      child.remove();
    }
  } else {
    copy = figma.createPage();
    copy.setPluginData(
      LOCALE_COPY_KEY,
      JSON.stringify({ sourcePageId: source.id, locale } satisfies LocaleCopyMarker),
    );
    const index = figma.root.children.indexOf(source);
    figma.root.insertChild(index + 1, copy);
  }
  copy.name = localeCopyPageName(source.name, localeLabel);

  for (const child of source.children) {
    const clone = child.clone();
    copy.appendChild(clone);
    copyStamps(child, clone);
  }
  return copy;
}
