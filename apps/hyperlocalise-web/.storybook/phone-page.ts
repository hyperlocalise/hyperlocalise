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
import knownProblems from "./phone-page-known-problems.json";

export const PHONE_VIEWPORT = {
  name: "Phone",
  styles: { width: "375px", height: "812px" },
  type: "mobile",
} as const;

/**
 * DESIGN.md, Small screens: a finger needs this much height, also where less is drawn. The width is
 * smaller, because the areas of two icon buttons beside each other must not overlap.
 */
export const TOUCH_AREA = { height: 44, width: 24 };
/** A field is wide and stands alone, so it can stay as high as on a computer. */
const FIELD_HEIGHT = 32;
/** The app's own header, which most stories leave out. */
const APP_HEADER = 60;
/** The space beside a page. Stories without the app around them leave it out. */
const PAGE_PADDING = 16;
// Fractions of a pixel, and borders that lie over each other.
const SLACK = 2;

// Customers' own pages, toasts, which stay on screen from one story to the next, switches that only
// the story has, and marks on a picture or timeline whose text also has a row in the list beside it.
const OTHER_CONTENT =
  "[data-slot='visual-editor-preview'], [data-slot='media-mark'], [aria-label='Story data'], [data-sonner-toaster], [aria-hidden='true'], [inert]";
const CONTROLS =
  "button, a[href], input:not([type='hidden']), select, textarea, [role='button'], [role='tab'], [role='checkbox'], [role='switch'], [role='combobox']";
/** Draw the border around a field and focus it, so a finger can touch them instead. */
const FIELD_FRAMES = "[data-slot='input-group'], [data-slot='combobox-chips']";
/** The app around a page, which brings the space beside it. */
const APP_FRAME = "[data-slot='page-actions-bar']";
const LOADING = "[aria-busy='true'], [data-slot='skeleton']";
const POLL_MS = 100;
const QUIET_POLLS = 4;
const MAX_POLLS = 40;

export const PHONE_PROBLEMS = {
  sideways: "The page slides sideways. Something in it is wider than the screen",
  offScreen: "These controls start or end outside the screen, where nothing scrolls to them",
  smallTouch: `These controls react to a touch in an area under ${TOUCH_AREA.height}px high or ${TOUCH_AREA.width}px wide. Use Button, or the touch-area class`,
  lowFirstRow: "The first row of the list is below the middle of the screen",
  hiddenMainButton: "The page's main button is not in view",
} as const;

const FIXED = "is fixed here";

export type PhoneProblem = keyof typeof PHONE_PROBLEMS;
/** What was found, with an example or a measure of each. */
export type PhoneProblems = Partial<Record<PhoneProblem, string[]>>;
export type KnownPhoneProblems = Record<string, Record<string, PhoneProblem[]>>;

const isScroller = (element: Element) =>
  /auto|scroll|hidden|clip/.test(getComputedStyle(element).overflowX);

function isInScroller(element: Element) {
  for (let box = element.parentElement; box && box !== document.body; box = box.parentElement) {
    if (isScroller(box) && box.scrollWidth > box.clientWidth) return true;
  }
  return false;
}

function nameOf(element: Element) {
  const name = element.getAttribute("aria-label") || element.textContent?.trim();
  return (name || element.getAttribute("data-slot") || element.tagName.toLowerCase()).slice(0, 40);
}

/** How large a control is for a finger: its box, or a larger layer over it such as `touch-area`. */
function touchAreaOf(element: Element) {
  const box = element.getBoundingClientRect();
  let { width, height } = box;
  for (const pseudo of ["::before", "::after"]) {
    const layer = getComputedStyle(element, pseudo);
    if (layer.content === "none" || layer.position !== "absolute") continue;
    width = Math.max(width, Number.parseFloat(layer.width) || 0);
    height = Math.max(height, Number.parseFloat(layer.height) || 0);
  }
  return { width, height };
}

function isTooSmall(control: Element) {
  // A label reacts for the field it holds.
  if (control.closest("label") || control.matches(":disabled")) return false;
  const area = touchAreaOf(control);
  if (control.matches("a")) {
    // A link that is only text is as high as its lines.
    const { paddingTop, borderTopWidth } = getComputedStyle(control);
    const frame = (Number.parseFloat(paddingTop) || 0) + (Number.parseFloat(borderTopWidth) || 0);
    if (frame === 0 && control.childElementCount === 0) return false;
    if (frame === 0 && area.height < 32) return false;
  }
  if (control.matches("input, textarea")) {
    const frame = control.closest(FIELD_FRAMES) ?? control;
    return frame.getBoundingClientRect().height < FIELD_HEIGHT - SLACK;
  }
  return area.width < TOUCH_AREA.width - SLACK || area.height < TOUCH_AREA.height - SLACK;
}

export function readPhoneProblems(
  canvas: HTMLElement,
  { firstRow }: { firstRow?: string } = {},
): PhoneProblems {
  const problems: PhoneProblems = {};
  const screen = document.documentElement;
  const room = canvas.querySelector(APP_FRAME) ? SLACK : PAGE_PADDING;
  if (screen.scrollWidth > screen.clientWidth + room) {
    problems.sideways = [`${screen.scrollWidth}px on a screen of ${screen.clientWidth}px`];
  }

  const controls = [...canvas.querySelectorAll(CONTROLS)].filter((control) => {
    if (!control.checkVisibility({ opacityProperty: true, visibilityProperty: true })) return false;
    const { width, height } = control.getBoundingClientRect();
    // Fields that only screen readers and forms use.
    return width > 1 && height > 1 && !control.closest(OTHER_CONTENT);
  });
  const offScreen = controls.filter((control) => {
    const { left, right } = control.getBoundingClientRect();
    return (left < -PAGE_PADDING || right > screen.clientWidth + SLACK) && !isInScroller(control);
  });
  if (offScreen.length > 0) problems.offScreen = offScreen.map(nameOf);
  const small = controls.filter(isTooSmall);
  if (small.length > 0) problems.smallTouch = [...new Set(small.map(nameOf))];

  if (firstRow) {
    const row = canvas.querySelector(firstRow);
    const top = row?.getBoundingClientRect().top;
    if (top === undefined) problems.lowFirstRow = [`No row matches ${firstRow}`];
    else if (top > window.innerHeight / 2 - APP_HEADER) {
      problems.lowFirstRow = [`${Math.round(top)}px from the top`];
    }
  }
  const mainButton = canvas.querySelector("[data-main-action]");
  if (mainButton) {
    const { top, bottom } = mainButton.getBoundingClientRect();
    if (top < 0 || bottom > window.innerHeight) problems.hiddenMainButton = [nameOf(mainButton)];
  }
  return problems;
}

let openRequests = 0;

/** Counts the page's requests, so that the check doesn't read a page that still loads. */
export function countRequests() {
  const fetch = window.fetch.bind(window);
  window.fetch = async (...request) => {
    openRequests += 1;
    try {
      return await fetch(...request);
    } finally {
      openRequests -= 1;
    }
  };
}

/** Waits until the page stops changing, because the check runs without the story's `play`. */
async function waitForPage(canvas: HTMLElement) {
  let previous: string | undefined;
  let quietPolls = 0;
  for (let poll = 0; poll < MAX_POLLS; poll += 1) {
    const text = canvas.innerText;
    const isQuiet = text === previous && openRequests === 0 && !canvas.querySelector(LOADING);
    quietPolls = isQuiet ? quietPolls + 1 : 0;
    previous = text;
    if (quietPolls >= QUIET_POLLS) return;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
  }
}

/** What breaks the rules, or what no longer does and has to leave the list of known problems. */
export function comparePhoneProblems(
  { title, name }: { title: string; name: string },
  problems: PhoneProblems,
  known: KnownPhoneProblems = knownProblems as KnownPhoneProblems,
): string[] {
  const list = ".storybook/phone-page-known-problems.json";
  const knownHere = new Set(known[title]?.[name]);
  const kinds = Object.keys(PHONE_PROBLEMS) as PhoneProblem[];
  return kinds.flatMap((kind) => {
    const found = problems[kind];
    if (found && !knownHere.has(kind)) {
      return [`${kind}: ${PHONE_PROBLEMS[kind]}:\n${found.map((item) => `  ${item}`).join("\n")}`];
    }
    if (!found && knownHere.has(kind)) return [`${kind} ${FIXED}. Remove it from ${list}.`];
    return [];
  });
}

/** Fails a page that breaks the phone rules in DESIGN.md. Set `phone.firstRow` for a list page. */
export async function checkPhonePage(story: {
  title: string;
  name: string;
  canvasElement: HTMLElement;
  parameters: Record<string, unknown> & { phone?: { disable?: boolean; firstRow?: string } };
}) {
  const { phone } = story.parameters;
  // Stories that set a width of their own are not about phones.
  if (phone?.disable || window.innerWidth !== Number.parseInt(PHONE_VIEWPORT.styles.width)) return;
  await waitForPage(story.canvasElement);
  const read = () => comparePhoneProblems(story, readPhoneProblems(story.canvasElement, phone));
  let problems = read();
  // Content that came in late can explain a difference, so look a second time.
  if (problems.length > 0) {
    await waitForPage(story.canvasElement);
    problems = read();
  }
  // In a long run a story's sample data sometimes doesn't arrive, and the page says so. A page
  // without content says nothing about what was fixed.
  const failedToLoad = /Couldn't load/.test(story.canvasElement.innerText);
  if (failedToLoad) problems = problems.filter((problem) => !problem.includes(FIXED));
  if (problems.length > 0) {
    throw new Error([`On a phone: ${story.title} / ${story.name}`, ...problems].join("\n\n"));
  }
}
