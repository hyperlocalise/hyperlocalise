import { textRuns, type ElementIds } from "../capture/measure";

import { PANEL_PORT, type FromPage, type LiveText, type ToPage } from "./protocol";

const SETTLE_MS = 300;
const KEY_ATTRIBUTE = "data-i18n-key";
const SOURCE_PATH_ATTRIBUTE = "data-i18n-source-path";
const STRINGS = "hyperlocalise-strings";
const SELECTED = "hyperlocalise-selected";
/** Highlights are drawn by the browser over the text, so the page's elements stay as they are. */
const HIGHLIGHT_CSS = `::highlight(${STRINGS}){text-decoration:underline dotted 2px #16a34a}
::highlight(${SELECTED}){background-color:#c7d2fe;color:#1f1f1f}`;
/** Pages act on any of these, so all are held back when a click chooses a string. */
const CLICK_EVENTS = ["pointerdown", "mousedown", "pointerup", "mouseup", "click"] as const;

type Shown = { element: Element; node: Text; original: string; applied: string | null };

/** Waits for the side panel. The page is put back when the panel closes or loses the page. */
export function listenForPanel(ids: ElementIds): void {
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PANEL_PORT) return;
    const live = new LivePage(document, ids, (message) => port.postMessage(message));
    port.onMessage.addListener((message: ToPage) => live.receive(message));
    port.onDisconnect.addListener(() => live.stop());
    live.start();
  });
}

/** Puts translations in the place of the page's texts, and says which text someone clicks. */
export class LivePage {
  private readonly shown = new Map<number, Shown>();
  private strings = new Set<number>();
  private selected: number[] = [];
  private picking = true;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private sheet: CSSStyleSheet | null = null;
  private readonly observer: MutationObserver;
  private readonly listeners = new AbortController();

  constructor(
    private readonly doc: Document,
    private readonly ids: ElementIds,
    private readonly send: (message: FromPage) => void,
  ) {
    this.observer = new MutationObserver(() => this.readSoon());
  }

  start(): void {
    const view = this.doc.defaultView;
    for (const name of CLICK_EVENTS) {
      view?.addEventListener(name, (event) => this.onClick(event), {
        capture: true,
        signal: this.listeners.signal,
      });
    }
    this.read();
  }

  receive(message: ToPage): void {
    if (message.type === "show") this.show(message.entries);
    else if (message.type === "picking") this.picking = message.on;
    else this.select(message.ids, message.scroll);
  }

  stop(): void {
    this.listeners.abort();
    this.observer.disconnect();
    clearTimeout(this.timer);
    for (const shown of this.shown.values()) putBack(shown);
    this.shown.clear();
    this.strings.clear();
    this.selected = [];
    const highlights = this.highlights();
    highlights?.delete(STRINGS);
    highlights?.delete(SELECTED);
    if (this.sheet) {
      this.doc.adoptedStyleSheets = this.doc.adoptedStyleSheets.filter(
        (sheet) => sheet !== this.sheet,
      );
    }
  }

  private readSoon() {
    // Not started again by each change: a page that never rests is still read.
    this.timer ??= setTimeout(() => this.read(), SETTLE_MS);
  }

  private read() {
    clearTimeout(this.timer);
    this.timer = undefined;
    const options = { subtree: true, childList: true, characterData: true };
    this.observer.observe(this.doc, options);
    const texts: LiveText[] = [];
    const seen = new Set<number>();
    for (const { element, node } of textRuns(this.doc)) {
      const root = element.getRootNode();
      if (root !== this.doc) this.observer.observe(root, options);
      const id = this.ids.idOf(element);
      const before = this.shown.get(id);
      const kept = before?.node === node && before.applied !== null && node.data === before.applied;
      if (!kept) this.shown.set(id, { element, node, original: node.data, applied: null });
      seen.add(id);
      texts.push({
        id,
        text: kept ? before.original : node.data,
        key: element.getAttribute(KEY_ATTRIBUTE)?.trim() || null,
        sourcePath: element.getAttribute(SOURCE_PATH_ATTRIBUTE)?.trim() || null,
      });
    }
    for (const [id, shown] of this.shown) {
      // What is hidden for now keeps its translation, and is put back at the end.
      if (!seen.has(id) && (shown.applied === null || !shown.node.isConnected)) {
        this.shown.delete(id);
      }
    }
    this.send({ type: "texts", texts });
  }

  private show(entries: { id: number; text: string | null }[]) {
    if (this.observer.takeRecords().length > 0) this.readSoon();
    const strings = new Set(entries.map(({ id }) => id));
    for (const [id, shown] of this.shown) if (!strings.has(id)) putBack(shown);
    for (const { id, text } of entries) {
      const shown = this.shown.get(id);
      if (!shown) continue;
      // The page changed it since it was read, so this is for the text before.
      if (shown.node.data !== (shown.applied ?? shown.original)) continue;
      if (text === null) {
        putBack(shown);
        continue;
      }
      const [, before = "", after = ""] = /^(\s*)[^]*?(\s*)$/.exec(shown.original) ?? [];
      const next = `${before}${text}${after}`;
      if (shown.node.data !== next) shown.node.data = next;
      shown.applied = next;
    }
    this.strings = strings;
    this.highlight();
    // Our own changes are not the page's.
    this.observer.takeRecords();
  }

  private select(ids: number[], scroll: boolean) {
    this.selected = ids;
    this.highlight();
    const first = ids.map((id) => this.shown.get(id)).find((shown) => shown?.node.isConnected);
    if (scroll) first?.element.scrollIntoView({ block: "center", behavior: "smooth" });
  }

  private highlights() {
    const { CSS: css, Highlight: highlight } = this.doc.defaultView ?? window;
    return typeof highlight === "function" ? css.highlights : null;
  }

  private highlight() {
    const highlights = this.highlights();
    if (!highlights) return;
    if (!this.sheet) {
      this.sheet = new CSSStyleSheet();
      this.sheet.replaceSync(HIGHLIGHT_CSS);
      this.doc.adoptedStyleSheets = [...this.doc.adoptedStyleSheets, this.sheet];
    }
    const rangesOf = (ids: Iterable<number>) =>
      Array.from(ids).flatMap((id) => {
        const node = this.shown.get(id)?.node;
        if (!node?.isConnected) return [];
        const range = this.doc.createRange();
        range.selectNodeContents(node);
        return [range];
      });
    highlights.set(STRINGS, new Highlight(...rangesOf(this.strings)));
    highlights.set(SELECTED, new Highlight(...rangesOf(this.selected)));
  }

  private onClick(event: Event) {
    if (!this.picking || !event.isTrusted) return;
    for (const target of event.composedPath()) {
      if (!(target instanceof Element)) continue;
      const id = this.ids.idOf(target);
      if (!this.strings.has(id)) continue;
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.type === "click") this.send({ type: "picked", id });
      return;
    }
  }
}

function putBack(shown: Shown) {
  if (shown.applied !== null && shown.node.data === shown.applied) shown.node.data = shown.original;
  shown.applied = null;
}
