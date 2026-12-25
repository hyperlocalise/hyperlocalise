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
import knownProblems from "./page-text-known-problems.json";

/** DESIGN.md, Typography: a page uses at most six text styles, counting size and weight together. */
export const MAX_TEXT_STYLES = 6;
/** DESIGN.md, Typography: the title of a page is 24px. */
export const PAGE_TITLE_SIZE = "24px";

// Not product pages: components on their own, the frame around pages, and surfaces with their own
// look. Stories can also opt out with `parameters: { pageText: { disable: true } }`.
const OTHER_STORIES = /^(UI|Packages|Marketing|Emails|App shell)\//i;

const NOT_COUNTED = [
  "script, style, svg",
  // Text that stands in for a picture.
  "[data-slot='avatar-fallback']",
  "[data-slot='marketing-mock-visual']",
  // Markup that people wrote themselves, and a customer's own page.
  ".ProseMirror",
  "[data-slot='visual-editor-preview']",
].join(",");

const LOADING = "[aria-busy='true'], [data-slot='skeleton']";
const POLL_MS = 100;
const QUIET_POLLS = 3;
const MAX_POLLS = 30;

type TextStyle = { style: string; count: number; example: string };

export type PageText = {
  textStyles: TextStyle[];
  /** The size of every `h1`, also of one that only screen readers announce. */
  titleSizes: string[];
  isLoading: boolean;
};

export type KnownProblems = Record<
  string,
  {
    /** How many text styles a story shows, for stories with more than six. */
    textStyles?: Record<string, number>;
    /** Stories without exactly one 24px `h1`. */
    pageTitle?: string[];
  }
>;

/** The page a story shows, or null when it shows only a part of one. */
export function findPage(canvas: HTMLElement): HTMLElement | null {
  const main = canvas.querySelector<HTMLElement>("main, [role='main']");
  if (main) return main;
  // Some pages get their `main` from a layout that the story leaves out.
  return findTitles(canvas).length > 0 ? canvas : null;
}

function findTitles(container: Element) {
  // A part of the page that is hidden until people open it has its title only then.
  return [...container.querySelectorAll("h1")].filter(
    (title) => !title.closest(NOT_COUNTED) && title.checkVisibility(),
  );
}

function isVisible(element: Element, page: Element) {
  if (!element.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
  for (let box: Element | null = element; box && box !== page; box = box.parentElement) {
    const { overflow, position } = getComputedStyle(box);
    // Text for screen readers only sits in a clipped box of one pixel.
    if (position === "absolute" && overflow === "hidden") {
      const { width, height } = box.getBoundingClientRect();
      if (width <= 1 && height <= 1) return false;
    }
  }
  return true;
}

export function readPageText(page: HTMLElement): PageText {
  const styles = new Map<string, TextStyle>();
  const add = (element: Element, text: string) => {
    // Separators and flags take the size of what they sit beside, or are pictures.
    if (!/[\p{L}\p{N}]/u.test(text) || element.closest(NOT_COUNTED)) return;
    if (isDecoration(element, page) || !isVisible(element, page)) return;
    const { fontSize, fontWeight } = getComputedStyle(element);
    const style = `${fontSize}/${fontWeight}`;
    const seen = styles.get(style);
    if (seen) seen.count += 1;
    else styles.set(style, { style, count: 1, example: text.trim().slice(0, 40) });
  };

  const texts = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const { parentElement, textContent } = texts.currentNode;
    if (parentElement) add(parentElement, textContent ?? "");
  }
  for (const field of page.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    "input:not([type='checkbox'], [type='radio'], [type='hidden'], [type='file']), textarea",
  )) {
    // The text of a textarea is also a text node, but only its first value.
    add(field, field.value || field.placeholder);
  }

  return {
    textStyles: [...styles.values()].sort((a, b) => a.count - b.count),
    titleSizes: findTitles(page).map((title) => getComputedStyle(title).fontSize),
    isLoading: page.querySelector(LOADING) !== null,
  };
}

/** Whether text is part of a drawing: screen readers skip it, and so does this count. */
function isDecoration(element: Element, page: Element) {
  const hidden = element.closest("[aria-hidden='true']");
  // An open dialog can hide the whole page, which doesn't make the page a drawing.
  return hidden !== null && hidden !== page && page.contains(hidden);
}

/** Waits until the page has its title and stops changing, because most stories don't wait for data. */
async function readSettledPageText(canvas: HTMLElement) {
  let previousText: string | undefined;
  let quietPolls = 0;
  let page = findPage(canvas);
  for (let poll = 0; page && poll < MAX_POLLS; poll += 1) {
    const text = page.innerText;
    quietPolls = text === previousText ? quietPolls + 1 : 0;
    previousText = text;
    const isReady = findTitles(page).length > 0 && !page.querySelector(LOADING);
    if (isReady && quietPolls >= QUIET_POLLS) break;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    page = findPage(canvas);
  }
  return page && readPageText(page);
}

/** What breaks the rules, or what no longer does and has to leave the list of known problems. */
export function findPageTextProblems(
  { title, name }: { title: string; name: string },
  { textStyles, titleSizes, isLoading }: PageText,
  known: KnownProblems = knownProblems,
): string[] {
  const problems: string[] = [];
  const list = ".storybook/page-text-known-problems.json";

  const count = textStyles.length;
  const knownCount = known[title]?.textStyles?.[name];
  if (count > (knownCount ?? MAX_TEXT_STYLES)) {
    problems.push(
      [
        `This page uses ${count} text styles, and a page uses at most ${MAX_TEXT_STYLES}. Rarest first:`,
        ...textStyles.map(
          (text) => `  ${text.style}, ${text.count} times, such as "${text.example}"`,
        ),
      ].join("\n"),
    );
  } else if (knownCount !== undefined && count < knownCount) {
    problems.push(
      count > MAX_TEXT_STYLES
        ? `This page is down to ${count} text styles. Lower its number in ${list}.`
        : `This page is down to ${count} text styles. Remove its number from ${list}.`,
    );
  }

  const hasOneTitle = titleSizes.length === 1 && titleSizes[0] === PAGE_TITLE_SIZE;
  // A page that is still loading may not know its title yet.
  const isWaitingForTitle = titleSizes.length === 0 && isLoading;
  const isKnownTitle = known[title]?.pageTitle?.includes(name) ?? false;
  if (!hasOneTitle && !isWaitingForTitle && !isKnownTitle) {
    problems.push(
      `A page has one h1 at ${PAGE_TITLE_SIZE}, and this one has ${titleSizes.length === 0 ? "none" : titleSizes.join(" and ")}. Use PageHeader.`,
    );
  } else if (hasOneTitle && isKnownTitle) {
    problems.push(`The title of this page is right now. Remove the story from ${list}.`);
  }

  return problems;
}

/** Fails a story that shows a whole page and breaks the type rules in DESIGN.md. */
export async function checkPageText(story: {
  title: string;
  name: string;
  canvasElement: HTMLElement;
  parameters: Record<string, unknown> & { pageText?: { disable?: boolean } };
}) {
  if (OTHER_STORIES.test(story.title) || story.parameters.pageText?.disable) return;
  const pageText = await readSettledPageText(story.canvasElement);
  const problems = pageText ? findPageTextProblems(story, pageText) : [];
  if (problems.length > 0) {
    throw new Error([`Page text: ${story.title} / ${story.name}`, ...problems].join("\n\n"));
  }
}
