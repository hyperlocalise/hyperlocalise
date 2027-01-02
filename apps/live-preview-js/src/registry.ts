import { MAX_KEY_LENGTH, MAX_STRINGS, type LayoutCounts, type PageString } from "./protocol";
import { compareGeometry, measureText, type Geometry } from "./layout";

/** Set on every place that shows the string being edited. */
export const ACTIVE_ATTRIBUTE = "data-hl-live-active";
/** Set on the places the translation does not fit. */
export const WARNING_ATTRIBUTE = "data-hl-live-warning";

/** The most places of one string that are measured, so a long list cannot stall the page. */
const MAX_MEASURED = 200;

export interface StringReference {
  key: string;
  /** The file that holds the key, when the key is in more than one file. */
  sourcePath?: string | undefined;
}

export interface FormatContext extends StringReference {
  /** The language of the draft. */
  locale: string;
  element: Element;
}

/**
 * Turns a draft into the text the page shows, such as `Hello {name}` into `Hello Ana`. Return
 * `null` to leave that place as it is.
 */
export type FormatDraft = (text: string, context: FormatContext) => string | null;

/** One place on the page that shows a string. */
interface Occurrence {
  element: Element;
  string: RegisteredString;
  /** The text node the string is in, or `null` when the element holds none or several. */
  slot: Text | null;
  /** The page's own text of the slot. */
  original: string;
  /** The text this SDK put in the slot, or `null` while it shows the page's own. */
  written: string | null;
}

interface RegisteredString {
  id: string;
  key: string;
  sourcePath: string | undefined;
  occurrences: Set<Occurrence>;
}

export interface Drafts {
  locale: string;
  activeId: string | null;
  texts: ReadonlyMap<string, string>;
}

const NO_DRAFTS: Drafts = { locale: "", activeId: null, texts: new Map() };

/**
 * The element's text, when it is one run. An element with several runs is formatted text, and
 * guessing which run is the string would break the page.
 */
function findSlot(element: Element): Text | null {
  const walker = element.ownerDocument.createTreeWalker(element, 0x4 /* NodeFilter.SHOW_TEXT */);
  let found: Text | null = null;
  while (walker.nextNode()) {
    const text = walker.currentNode as Text;
    if (!text.data.trim()) continue;
    if (found) return null;
    found = text;
  }
  return found;
}

/** Puts text where the original's words are, keeping the space around them. */
function withSpaceOf(original: string, text: string) {
  const lead = /^\s*/.exec(original)?.[0] ?? "";
  const trail = /\s*$/.exec(original)?.[0] ?? "";
  return `${lead}${text}${trail}`;
}

/**
 * The strings a page shows and where. It follows the page as it renders again or moves to
 * another route, writes drafts into the places that show them, and can give every place its own
 * text back. Drafts live in this object and in the page's text nodes only.
 *
 * Only the data of existing text nodes changes. A framework that renders the page keeps its
 * nodes, and when it writes to one, that text becomes the place's own.
 */
export class StringRegistry {
  private readonly strings = new Map<string, RegisteredString>();
  private readonly occurrences = new Map<Element, Occurrence>();
  private readonly registered = new Map<Element, StringReference>();
  private readonly observer: MutationObserver;
  private readonly selector: string;
  private drafts = NO_DRAFTS;
  private nextId = 1;
  private running = false;

  constructor(
    private readonly doc: Document,
    private readonly options: {
      keyAttribute: string;
      sourcePathAttribute: string;
      format?: FormatDraft | undefined;
      /** Called when the page shows other strings than before. */
      onStringsChange: () => void;
      /** Called when the page changed under the drafts. */
      onPageChange: () => void;
    },
  ) {
    this.selector = `[${options.keyAttribute.replace(/[^\w-]/g, "\\$&")}]`;
    // Observers run before the page is painted, so a render never shows the old text first.
    this.observer = new MutationObserver(() => this.refresh());
  }

  /** Names the string an element shows, for elements that cannot carry an attribute. */
  register(element: Element, reference: StringReference): () => void {
    const entry = { ...reference };
    this.registered.set(element, entry);
    if (this.running) this.refresh();
    return () => {
      if (this.registered.get(element) !== entry) return;
      this.registered.delete(element);
      if (this.running) this.refresh();
    };
  }

  start() {
    if (this.running) return;
    this.running = true;
    this.observer.observe(this.doc.documentElement, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [this.options.keyAttribute, this.options.sourcePathAttribute],
    });
    this.refresh();
  }

  /** Gives every place its own text back and stops following the page. */
  stop() {
    if (!this.running) return;
    // Text the page wrote since the last look is its own, and must not be replaced below.
    this.refresh();
    this.running = false;
    this.observer.disconnect();
    for (const occurrence of this.occurrences.values()) this.release(occurrence);
    this.occurrences.clear();
    this.strings.clear();
    this.drafts = NO_DRAFTS;
  }

  list(): PageString[] {
    const list: PageString[] = [];
    for (const string of this.strings.values()) {
      if (string.occurrences.size === 0) continue;
      list.push({
        id: string.id,
        key: string.key,
        ...(string.sourcePath ? { sourcePath: string.sourcePath } : {}),
        count: string.occurrences.size,
      });
    }
    return list;
  }

  show(drafts: Drafts) {
    if (!this.running) return;
    const activeChanged = drafts.activeId !== this.drafts.activeId;
    this.drafts = drafts;
    for (const occurrence of this.occurrences.values()) this.apply(occurrence);
    if (activeChanged) this.revealActive();
  }

  /**
   * Lays the page out with its own text, then with the draft, and says how the places of the
   * string being edited fare. It does not yield in between, so the page's text never shows.
   */
  checkLayout(): { id: string; counts: LayoutCounts } | null {
    const string = this.activeString();
    if (!string) return null;
    const counts: LayoutCounts = {
      fits: 0,
      clipped: 0,
      ellipsis: 0,
      overflow: 0,
      existing: 0,
      unknown: 0,
      unsupported: 0,
    };
    const measured: { occurrence: Occurrence; slot: Text; written: string; original?: Geometry }[] =
      [];
    for (const occurrence of string.occurrences) {
      const { slot, written } = occurrence;
      if (!slot) counts.unsupported += 1;
      else if (measured.length >= MAX_MEASURED) counts.unknown += 1;
      else measured.push({ occurrence, slot, written: written ?? slot.data });
    }
    const view = this.doc.defaultView;
    const scroll = view ? { left: view.scrollX, top: view.scrollY } : null;
    try {
      for (const { slot, occurrence } of measured) slot.data = occurrence.original;
      for (const entry of measured) entry.original = measureText(entry.slot);
    } finally {
      for (const { slot, written } of measured) slot.data = written;
    }
    for (const { occurrence, slot, original } of measured) {
      const outcome = compareGeometry(original ?? { reliable: false }, measureText(slot));
      counts[outcome] += 1;
      occurrence.element.toggleAttribute(
        WARNING_ATTRIBUTE,
        outcome === "clipped" || outcome === "ellipsis" || outcome === "overflow",
      );
    }
    if (view && scroll && (view.scrollX !== scroll.left || view.scrollY !== scroll.top)) {
      view.scrollTo({ ...scroll, behavior: "instant" });
    }
    return { id: string.id, counts };
  }

  private activeString() {
    if (this.drafts.activeId === null) return null;
    for (const string of this.strings.values()) {
      if (string.id === this.drafts.activeId && string.occurrences.size > 0) return string;
    }
    return null;
  }

  /** Reads the page again: which elements show strings, and what the page wrote into them. */
  private refresh() {
    const references = this.references();
    let stringsChanged = false;
    let pageChanged = false;
    const activeWasShown = this.activeString() !== null;

    for (const [element, occurrence] of this.occurrences) {
      const reference = references.get(element);
      if (
        reference &&
        reference.key === occurrence.string.key &&
        (reference.sourcePath || undefined) === occurrence.string.sourcePath
      ) {
        continue;
      }
      // An element the page removed may come back, so it gets its text back too.
      this.release(occurrence);
      occurrence.string.occurrences.delete(occurrence);
      this.occurrences.delete(element);
      stringsChanged = true;
    }

    for (const [element, reference] of references) {
      const known = this.occurrences.get(element);
      if (known) {
        if (this.reread(known)) pageChanged = true;
        continue;
      }
      const string = this.stringFor(reference);
      if (!string) continue;
      const slot = findSlot(element);
      const occurrence: Occurrence = {
        element,
        string,
        slot,
        original: slot?.data ?? "",
        written: null,
      };
      string.occurrences.add(occurrence);
      this.occurrences.set(element, occurrence);
      this.apply(occurrence);
      stringsChanged = true;
    }

    if (!activeWasShown && this.activeString()) this.revealActive();
    if (stringsChanged) this.options.onStringsChange();
    if (stringsChanged || pageChanged) this.options.onPageChange();
  }

  private references() {
    const references = new Map<Element, StringReference>();
    const { keyAttribute, sourcePathAttribute } = this.options;
    for (const element of Array.from(this.doc.querySelectorAll(this.selector))) {
      // The page's title and the like are not laid out.
      if (element.closest("head")) continue;
      references.set(element, {
        key: element.getAttribute(keyAttribute) ?? "",
        sourcePath:
          element.closest(`[${sourcePathAttribute}]`)?.getAttribute(sourcePathAttribute) ??
          undefined,
      });
    }
    for (const [element, reference] of this.registered) {
      if (element.isConnected) references.set(element, reference);
    }
    return references;
  }

  private stringFor(reference: StringReference) {
    const { key } = reference;
    const sourcePath = reference.sourcePath || undefined;
    if (!key || key.length > MAX_KEY_LENGTH || (sourcePath?.length ?? 0) > MAX_KEY_LENGTH) {
      return null;
    }
    const identity = JSON.stringify([key, sourcePath ?? null]);
    let string = this.strings.get(identity);
    if (!string) {
      if (this.strings.size >= MAX_STRINGS) this.forgetUnused();
      if (this.strings.size >= MAX_STRINGS) return null;
      string = { id: `s${this.nextId}`, key, sourcePath, occurrences: new Set() };
      this.nextId += 1;
      this.strings.set(identity, string);
    }
    return string;
  }

  /** Strings of earlier routes keep their id in case they return, until there are too many. */
  private forgetUnused() {
    for (const [identity, string] of this.strings) {
      if (string.occurrences.size === 0) this.strings.delete(identity);
    }
  }

  /** Takes over text the page wrote since the last look. Returns whether it wrote any. */
  private reread(occurrence: Occurrence) {
    const slot = findSlot(occurrence.element);
    if (slot === occurrence.slot && (!slot || slot.data === this.shown(occurrence))) return false;
    // A place the page formatted differently: the part this SDK wrote goes back first.
    if (slot !== occurrence.slot) this.restore(occurrence);
    occurrence.slot = slot;
    occurrence.original = slot?.data ?? "";
    occurrence.written = null;
    this.apply(occurrence);
    return true;
  }

  private shown(occurrence: Occurrence) {
    return occurrence.written ?? occurrence.original;
  }

  private apply(occurrence: Occurrence) {
    const { element, string, slot } = occurrence;
    const active = string.id === this.drafts.activeId;
    if (element.hasAttribute(ACTIVE_ATTRIBUTE) !== active) {
      element.toggleAttribute(ACTIVE_ATTRIBUTE, active);
    }
    if (!active) element.removeAttribute(WARNING_ATTRIBUTE);
    if (!slot) return;
    const draft = this.drafts.texts.get(string.id);
    const text = draft === undefined ? null : this.format(draft, occurrence);
    if (text === null) {
      this.restore(occurrence);
      return;
    }
    const next = withSpaceOf(occurrence.original, text);
    occurrence.written = next;
    if (slot.data !== next) slot.data = next;
  }

  private format(draft: string, { element, string }: Occurrence) {
    if (!this.options.format) return draft;
    try {
      const text = this.options.format(draft, {
        key: string.key,
        sourcePath: string.sourcePath,
        locale: this.drafts.locale,
        element,
      });
      return typeof text === "string" ? text : null;
    } catch {
      // A half-typed message often does not parse. Its raw text says more than nothing.
      return draft;
    }
  }

  private restore(occurrence: Occurrence) {
    const { slot, written, original } = occurrence;
    occurrence.written = null;
    if (slot && written !== null && slot.data === written) slot.data = original;
  }

  private release(occurrence: Occurrence) {
    this.restore(occurrence);
    occurrence.element.removeAttribute(ACTIVE_ATTRIBUTE);
    occurrence.element.removeAttribute(WARNING_ATTRIBUTE);
  }

  /** Brings the string being edited into view, unless a place that shows it already is. */
  private revealActive() {
    const view = this.doc.defaultView;
    const elements = [...(this.activeString()?.occurrences ?? [])].map(({ element }) => element);
    if (!view || elements.length === 0) return;
    const inView = elements.some((element) => {
      const rect = element.getBoundingClientRect();
      return rect.height > 0 && rect.top >= 0 && rect.bottom <= view.innerHeight;
    });
    if (!inView) elements[0]?.scrollIntoView({ block: "center" });
  }
}
