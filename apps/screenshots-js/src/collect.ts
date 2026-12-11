import type { CollectedKeys, RawKeyRect } from "./markers";

export interface CollectArgs {
  /** Attributes that hold a key, checked in order. */
  keyAttributes: string[];
  /** Attribute that holds the key's source file, read from the same element. */
  fileAttribute: string;
  /** Read tags that `@hyperlocalise/screenshots/tagging` put into rendered text. */
  textTags: boolean;
  /** Measure against the whole document instead of the viewport. */
  fullPage: boolean;
  /** Measure against this element instead, for element screenshots. */
  selector?: string;
}

/**
 * Finds where every tagged key renders. Playwright serializes this function into the page,
 * so it must not use anything from outside its own body.
 */
export async function collectKeysInPage(args: CollectArgs): Promise<CollectedKeys> {
  const fonts = (document as Document & { fonts?: { ready?: Promise<unknown> } }).fonts;
  if (fonts?.ready) {
    await fonts.ready;
  }
  let originX = 0;
  let originY = 0;
  let width = window.innerWidth;
  let height = window.innerHeight;
  if (args.selector) {
    const root = document.querySelector(args.selector);
    if (!root) {
      throw new Error(`No element matches ${args.selector}`);
    }
    const box = root.getBoundingClientRect();
    originX = box.left;
    originY = box.top;
    width = box.width;
    height = box.height;
  } else if (args.fullPage) {
    originX = -window.scrollX;
    originY = -window.scrollY;
    const doc = document.documentElement;
    width = Math.max(
      doc.scrollWidth,
      document.body ? document.body.scrollWidth : 0,
      window.innerWidth,
    );
    height = Math.max(
      doc.scrollHeight,
      document.body ? document.body.scrollHeight : 0,
      window.innerHeight,
    );
  }

  const rects: RawKeyRect[] = [];
  const isShown = (element: Element) => {
    const style = window.getComputedStyle(element);
    return style.visibility !== "hidden" && style.display !== "none" && Number(style.opacity) !== 0;
  };
  const push = (key: string, filePath: string | undefined, box: DOMRect) => {
    if (!key || box.width <= 0 || box.height <= 0) {
      return;
    }
    const rect: RawKeyRect = {
      key,
      left: box.left - originX,
      top: box.top - originY,
      width: box.width,
      height: box.height,
    };
    if (filePath) {
      rect.filePath = filePath;
    }
    rects.push(rect);
  };

  const selector = args.keyAttributes.map((name) => `[${CSS.escape(name)}]`).join(",");
  if (selector) {
    for (const element of Array.from(document.querySelectorAll(selector))) {
      if (!isShown(element)) {
        continue;
      }
      let key = "";
      for (const name of args.keyAttributes) {
        key = (element.getAttribute(name) ?? "").trim();
        if (key) {
          break;
        }
      }
      const filePath = (element.getAttribute(args.fileAttribute) ?? "").trim() || undefined;
      push(key, filePath, element.getBoundingClientRect());
    }
  }

  if (args.textTags && document.body) {
    const start = "⁣";
    const end = "⁤";
    const decode = (body: string): { key: string; filePath?: string } | undefined => {
      if (body.length === 0 || body.length % 8 !== 0) {
        return undefined;
      }
      const bytes = new Uint8Array(body.length / 8);
      for (let i = 0; i < body.length; i++) {
        const char = body[i];
        if (char !== "​" && char !== "‌") {
          return undefined;
        }
        const index = Math.floor(i / 8);
        bytes[index] = ((bytes[index] ?? 0) << 1) | (char === "‌" ? 1 : 0);
      }
      const payload = new TextDecoder().decode(bytes);
      const split = payload.indexOf("\n");
      return split === -1
        ? { key: payload }
        : { filePath: payload.slice(0, split), key: payload.slice(split + 1) };
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.nodeValue ?? "";
      if (!text.includes(start)) {
        continue;
      }
      const parent = node.parentElement;
      if (!parent || !isShown(parent)) {
        continue;
      }
      // The text a tag belongs to runs from the previous tag, or the start of the node, to it.
      let segmentStart = 0;
      for (let at = text.indexOf(start); at !== -1; at = text.indexOf(start, segmentStart)) {
        const close = text.indexOf(end, at);
        if (close === -1) {
          break;
        }
        const tag = decode(text.slice(at + 1, close));
        if (tag) {
          const range = document.createRange();
          range.setStart(node, segmentStart);
          range.setEnd(node, at);
          let box = range.getBoundingClientRect();
          if (box.width <= 0 || box.height <= 0) {
            // Rich text puts the message start in an earlier node; mark the element instead.
            box = parent.getBoundingClientRect();
          }
          push(tag.key, tag.filePath, box);
        }
        segmentStart = close + 1;
      }
    }
  }

  return { width, height, rects };
}
