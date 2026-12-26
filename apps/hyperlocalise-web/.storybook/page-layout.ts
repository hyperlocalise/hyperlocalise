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

// Components on their own show their variants beside each other.
const OTHER_STORIES = /^(UI|Marketing|Emails)\//i;

const DIALOG = "[role='dialog'], [role='alertdialog']";
const SOLID_BUTTON = "[data-slot='button'].bg-primary-solid";
/** Drawings of the product, and what people wrote themselves. */
const NOT_OURS =
  "[aria-hidden='true'], .ProseMirror, [data-slot='marketing-mock-visual'], [data-slot='visual-editor-preview']";
/** How much of a line, in parts of its font size, may be cut off above or below. */
const MAX_CUT = 0.2;

function isVisible(element: Element) {
  return element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}

/** What people look at: the dialog on top, or the page when none is open. */
export function findView(root: HTMLElement): HTMLElement {
  const dialogs = [...root.querySelectorAll<HTMLElement>(DIALOG)].filter(isVisible);
  return dialogs.at(-1) ?? root;
}

/**
 * The words on the solid buttons that people can press now. A button with only an icon doesn't
 * count: Play and Send are tools, and don't answer what to do next.
 */
export function findSolidButtons(view: HTMLElement): string[] {
  return [...view.querySelectorAll<HTMLElement>(SOLID_BUTTON)]
    .filter((button) => isVisible(button) && !button.parentElement?.closest(NOT_OURS))
    .filter((button) => !button.matches(":disabled, [aria-disabled='true'], [data-disabled]"))
    .map(readWords)
    .filter((label) => label !== "");
}

/** The text in an element, without the words that only screen readers get, in a box of one pixel. */
function readWords(element: HTMLElement) {
  const hidden = [...element.querySelectorAll("*")].filter(
    (child) => getComputedStyle(child).position === "absolute" && child.clientWidth === 1,
  );
  const texts = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let words = "";
  while (texts.nextNode()) {
    if (!hidden.some((child) => child.contains(texts.currentNode))) {
      words += texts.currentNode.textContent ?? "";
    }
  }
  return words.trim();
}

/** The nearest box that hides what is above and below it, and doesn't scroll. */
function findClip(element: Element, root: Element) {
  for (let box: Element | null = element; box && box !== root; box = box.parentElement) {
    const { overflowY, display } = getComputedStyle(box);
    if (display === "inline" || display === "contents") continue;
    if (overflowY === "auto" || overflowY === "scroll") return null;
    if (overflowY === "hidden" || overflowY === "clip") return box;
  }
  return null;
}

/** Lines of text of which only a part of the height shows. */
export function findCutText(root: HTMLElement): string[] {
  const cut = new Set<string>();
  const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  while (texts.nextNode()) {
    const { parentElement: element, textContent } = texts.currentNode;
    if (!element || !/[\p{L}\p{N}]/u.test(textContent ?? "")) continue;
    if (element.closest(NOT_OURS) || element.closest("script, style, svg")) continue;
    const clip = findClip(element, root);
    if (!clip || !isVisible(element)) continue;
    const box = clip.getBoundingClientRect();
    // Text for screen readers only sits in a box of one pixel.
    if (box.width <= 1 || box.height <= 1) continue;
    const fontSize = Number.parseFloat(getComputedStyle(element).fontSize);
    const range = document.createRange();
    range.selectNodeContents(texts.currentNode);
    for (const line of range.getClientRects()) {
      if (line.bottom <= box.top || line.top >= box.bottom || line.width === 0) continue;
      // The middle of a line is where its letters are, about as high as the font size.
      const middle = (line.top + line.bottom) / 2;
      const above = box.top - (middle - fontSize / 2);
      const below = middle + fontSize / 2 - box.bottom;
      if (Math.max(above, below) > fontSize * MAX_CUT) {
        cut.add((textContent ?? "").trim().slice(0, 40));
        break;
      }
    }
  }
  return [...cut];
}

export function findPageLayoutProblems(solidButtons: string[], cutText: string[]): string[] {
  const problems: string[] = [];
  if (solidButtons.length > 1) {
    problems.push(
      `A view has one solid button, for what most people do next, and this one has ${solidButtons.length}: ${quote(solidButtons)}. Give the others variant="outline". For a choice, use SegmentedControl or ToggleGroup.`,
    );
  }
  if (cutText.length > 0) {
    problems.push(
      `Text is cut off above or below: ${quote(cutText)}. Give its box more height, or cut it at its end with lineClamp or truncate.`,
    );
  }
  return problems;
}

function quote(texts: string[]) {
  return texts.map((text) => `"${text}"`).join(", ");
}

/**
 * Fails a story that breaks these rules in DESIGN.md. A story that shows several views at once opts
 * out of the first with `parameters: { oneSolidButton: false }`, and says why.
 */
export function checkPageLayout(story: {
  title: string;
  name: string;
  parameters: Record<string, unknown> & { oneSolidButton?: boolean };
}) {
  if (OTHER_STORIES.test(story.title)) return;
  const solidButtons =
    story.parameters.oneSolidButton === false ? [] : findSolidButtons(findView(document.body));
  const problems = findPageLayoutProblems(solidButtons, findCutText(document.body));
  if (problems.length > 0) {
    throw new Error([`Page layout: ${story.title} / ${story.name}`, ...problems].join("\n\n"));
  }
}
