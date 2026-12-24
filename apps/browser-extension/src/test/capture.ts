import type { Capture, PageSnapshot } from "../capture/types";

export const PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mP8z8BQz0AEYBxVSF+FABJADveWkH6oAAAAAElFTkSuQmCC";

/** A capture of a page with this body. Its elements carry their capture IDs already. */
export function captureOf(
  body: string,
  snapshot: Partial<PageSnapshot> = {},
  changes: Partial<Capture> = {},
): Capture {
  return {
    id: "capture",
    mode: "preview",
    tabId: 1,
    capturedAt: "2026-12-24T10:20:30.000Z",
    info: { title: "Account", locale: "en-US", direction: "ltr" },
    nameHints: null,
    measure: {
      texts: [],
      values: [],
      pictures: [],
      opaque: [],
      scroll: { x: 0, y: 0 },
      viewport: { width: 1000, height: 700 },
      pageSize: { width: 1000, height: 700 },
    },
    screenshot: null,
    snapshot: {
      files: {
        "index.html": `<!DOCTYPE html><html><head></head><body>${body}</body></html>`,
        "style-1.css": '.card[data-state="open"] #menu{color:red}',
      },
      resources: [],
      nodes: [],
      problems: [],
      blockedOrigins: [],
      ...snapshot,
    },
    ...changes,
  };
}
