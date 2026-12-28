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
import { isRtlLocale } from "@/lib/i18n/locales";
import {
  HTML_PREVIEW_ACTIVE_ATTRIBUTE,
  HTML_PREVIEW_WARNING_ATTRIBUTE,
} from "@/lib/visual-context/html-preview-document";
import type { PreviewBundleManifest } from "@/lib/visual-context/preview-bundle-manifest";

/** What the preview shows in each mapped node: the translation, or the source to compare. */
export type HtmlPreviewTextMode = "target" | "source";

/**
 * A string's text as the editor has it: the target is the unsaved draft when there is one,
 * and `null` while the editor has not loaded it yet.
 */
export type HtmlPreviewStringText = { sourceText: string; targetText: string | null };

/** Finds the text of a string the bundle shows, by key and, when the node names it, file. */
export type HtmlPreviewStringLookup = (
  key: string,
  sourcePath?: string,
) => HtmlPreviewStringText | undefined;

function textFor(text: HtmlPreviewStringText, mode: HtmlPreviewTextMode): string | null {
  if (mode === "source") return text.sourceText;
  // Not loaded yet: the captured text is a better guess than the source.
  if (text.targetText === null) return null;
  // A string with no translation yet shows its source, as the product would.
  return text.targetText.trim() ? text.targetText : text.sourceText;
}

/**
 * The text of each node, by node ID. Nodes of the string being edited show its draft; other
 * nodes show their string's translation when the editor has it loaded. A node missing from
 * the result, including one whose translation is not loaded yet, keeps the text it was
 * captured with.
 */
export function resolveHtmlPreviewTexts(input: {
  nodes: PreviewBundleManifest["nodes"];
  activeNodeIds: ReadonlySet<string>;
  active: HtmlPreviewStringText;
  mode: HtmlPreviewTextMode;
  lookup?: HtmlPreviewStringLookup;
}): Map<string, string> {
  const texts = new Map<string, string>();
  for (const node of input.nodes) {
    if (input.activeNodeIds.has(node.id)) {
      texts.set(node.id, textFor(input.active, input.mode) ?? input.active.sourceText);
      continue;
    }
    const lookedUp = input.lookup?.(node.key, node.sourcePath);
    const text = lookedUp ? textFor(lookedUp, input.mode) : null;
    if (text !== null) texts.set(node.id, text);
  }
  return texts;
}

/**
 * Where a node's text is written: the element itself when it holds only text, or its one
 * text node when it also holds icons or wrappers. A node with several runs of text is rich
 * text the preview cannot rewrite without guessing which run is the string.
 */
type HtmlPreviewTextSlot = { kind: "element"; element: Element } | { kind: "text"; text: Text };

function findTextSlot(element: Element): HtmlPreviewTextSlot | null {
  if (element.childElementCount === 0) return { kind: "element", element };
  const doc = element.ownerDocument;
  const walker = doc.createTreeWalker(element, 0x4 /* NodeFilter.SHOW_TEXT */);
  let found: Text | null = null;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (!node.data.trim()) continue;
    if (found) return null;
    found = node;
  }
  return found ? { kind: "text", text: found } : null;
}

function readSlot(slot: HtmlPreviewTextSlot) {
  return slot.kind === "element" ? (slot.element.textContent ?? "") : slot.text.data;
}

function writeSlot(slot: HtmlPreviewTextSlot, text: string) {
  if (readSlot(slot) === text) return;
  if (slot.kind === "element") slot.element.textContent = text;
  else slot.text.data = text;
}

export type HtmlPreviewApplyResult = {
  /** Nodes of the string being edited that the page does not have. */
  missingActiveNodeIds: string[];
  /** Nodes of the string being edited whose text the preview cannot replace. */
  unsupportedActiveNodeIds: string[];
  /** The first element of the string being edited, to bring into view. */
  firstActiveElement: Element | null;
};

/**
 * Writes texts into a rendered preview, as text, never markup. Remembers what each node
 * was captured with, so a node that has no text any more gets it back.
 */
export class HtmlPreviewTextWriter {
  private readonly slots = new Map<string, HtmlPreviewTextSlot | null>();
  private readonly captured = new Map<string, string>();
  private readonly elements = new Map<string, Element>();

  constructor(private readonly doc: Document) {
    for (const element of doc.querySelectorAll("[data-hl-node]")) {
      const id = element.getAttribute("data-hl-node");
      // The bundle maps each node to one element; the first one wins if not.
      if (id && !this.elements.has(id)) this.elements.set(id, element);
    }
    for (const [id, element] of this.elements) {
      const slot = findTextSlot(element);
      this.slots.set(id, slot);
      if (slot) this.captured.set(id, readSlot(slot));
    }
  }

  element(nodeId: string): Element | null {
    return this.elements.get(nodeId) ?? null;
  }

  /** Marks the nodes the translation does not fit, and clears the mark everywhere else. */
  markWarnings(nodeIds: ReadonlySet<string>) {
    for (const [id, element] of this.elements) {
      element.toggleAttribute(HTML_PREVIEW_WARNING_ATTRIBUTE, nodeIds.has(id));
    }
  }

  apply(input: {
    texts: ReadonlyMap<string, string>;
    activeNodeIds: ReadonlySet<string>;
    locale: string;
  }): HtmlPreviewApplyResult {
    const root = this.doc.documentElement;
    root.setAttribute("lang", input.locale.replaceAll("_", "-"));
    root.setAttribute("dir", isRtlLocale(input.locale) ? "rtl" : "ltr");

    for (const [id, slot] of this.slots) {
      if (!slot) continue;
      writeSlot(slot, input.texts.get(id) ?? this.captured.get(id) ?? "");
    }

    const missingActiveNodeIds: string[] = [];
    const unsupportedActiveNodeIds: string[] = [];
    let firstActiveElement: Element | null = null;
    for (const [id, element] of this.elements) {
      const active = input.activeNodeIds.has(id);
      element.toggleAttribute(HTML_PREVIEW_ACTIVE_ATTRIBUTE, active);
      if (active) {
        firstActiveElement ??= element;
        if (!this.slots.get(id)) unsupportedActiveNodeIds.push(id);
      }
    }
    for (const id of input.activeNodeIds) {
      if (!this.elements.has(id)) missingActiveNodeIds.push(id);
    }
    return { missingActiveNodeIds, unsupportedActiveNodeIds, firstActiveElement };
  }
}
