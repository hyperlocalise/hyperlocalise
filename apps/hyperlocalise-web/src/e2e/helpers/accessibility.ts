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
/** What a keyboard, a screen reader, a small window and the dark theme need, on any page. */
import type { Locator, Page } from "playwright";
import { expect } from "vite-plus/test";

export const DESKTOP = { width: 1280, height: 720 };
export const PHONE = { width: 375, height: 812 };
/** WCAG AA for text of a normal size. */
export const MIN_CONTRAST = 4.5;
/** WCAG AA for text of 24 px, or bold text of 18.66 px. */
const MIN_LARGE_CONTRAST = 3;
export const LONG_WORD =
  "Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamten".repeat(4);
export const LONG_TEXT = `${"Une traduction bien plus longue que le texte source. ".repeat(12)}${LONG_WORD}`;
const PAGE_TIMEOUT_MS = 30_000;

/** The page itself must not scroll sideways: only a table may, inside its own box. */
export async function expectNoSidewaysScroll(page: Page) {
  const { content, width } = await page.evaluate(() => ({
    content: document.documentElement.scrollWidth,
    width: document.documentElement.clientWidth,
  }));
  expect(content).toBeLessThanOrEqual(width);
}

export async function expectInsideWindow(page: Page, locator: Locator) {
  const box = (await locator.boundingBox())!;
  const { width, height } = page.viewportSize()!;
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(width);
  expect(box.y + box.height).toBeLessThanOrEqual(height);
}

/** An open dialog fits the window, does not scroll sideways, and its last button can be reached. */
export async function expectDialogFits(page: Page, dialog: Locator, action: Locator) {
  // The dialog may still be growing into place.
  await dialog.evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: false }).map((animation) => animation.finished)),
  );
  await expectInsideWindow(page, dialog);
  const overflow = await dialog.evaluate((element) => {
    const parts = [element, ...element.querySelectorAll<HTMLElement>(".overflow-y-auto")];
    return Math.max(...parts.map((part) => part.scrollWidth - part.clientWidth));
  });
  expect(overflow).toBeLessThanOrEqual(0);
  await action.scrollIntoViewIfNeeded();
  await expectInsideWindow(page, action);
}

/** What each element's own text looks like: its contrast with the first solid background behind it. */
function readTexts(locator: Locator) {
  return locator.evaluateAll((elements) => {
    const context = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    })!;
    const paint = (colors: string[]) => {
      context.clearRect(0, 0, 1, 1);
      for (const color of colors) {
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
      }
      return [...context.getImageData(0, 0, 1, 1).data] as [number, number, number, number];
    };
    const luminance = (rgb: number[]) => {
      const [red, green, blue] = rgb.slice(0, 3).map((value) => {
        const channel = value / 255;
        return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
      });
      return 0.2126 * red! + 0.7152 * green! + 0.0722 * blue!;
    };
    return elements.map((element) => {
      const layers: string[] = [];
      let node: Element | null = element;
      while (node) {
        const color = getComputedStyle(node).backgroundColor;
        layers.unshift(color);
        if (paint([color])[3] === 255) {
          break;
        }
        // Out of a shadow root, such as the file tree's, to the element that holds it.
        node = node.parentElement ?? (node.getRootNode() as Partial<ShadowRoot>).host ?? null;
      }
      const { color, fontSize, fontWeight } = getComputedStyle(element);
      const background = luminance(paint(layers));
      const text = luminance(paint([...layers, color]));
      const size = Number.parseFloat(fontSize);
      const { width, height } = element.getBoundingClientRect();
      return {
        background,
        ratio: (Math.max(background, text) + 0.05) / (Math.min(background, text) + 0.05),
        isLarge: size >= 24 || (size >= 18.66 && Number(fontWeight) >= 700),
        text: [...element.childNodes]
          .filter((child) => child.nodeType === Node.TEXT_NODE)
          .map((child) => child.textContent!.trim())
          .join(" ")
          .trim(),
        isShown: width > 3 && height > 3 && element.checkVisibility({ opacityProperty: true }),
        isActive: !element.closest(":disabled, [aria-disabled=true], [data-disabled]"),
      };
    });
  });
}

/** The contrast of an element's text with the first solid background behind it. */
export async function textContrast(locator: Locator) {
  await locator.waitFor();
  return (await readTexts(locator))[0]!;
}

/** The texts on the page that are too faint to read, by WCAG AA. A disabled control's may be. */
export async function faintTexts(page: Page) {
  const texts = await readTexts(page.locator("body *:not(script, style, noscript)"));
  // So that a page that did not load does not count as readable.
  expect(texts.filter(({ text, isShown }) => text && isShown).length).toBeGreaterThan(10);
  return texts
    .filter(
      ({ text, isShown, isActive, isLarge, ratio }) =>
        text && isShown && isActive && ratio < (isLarge ? MIN_LARGE_CONTRAST : MIN_CONTRAST),
    )
    .map(({ text, ratio }) => `${text.slice(0, 60)}: ${ratio.toFixed(2)}`);
}

export const hasFocusInside = (locator: Locator) =>
  locator.evaluate((element) => element.contains(document.activeElement));
/** Also for an element in a shadow root, such as a row of the file tree. */
export const isFocused = (locator: Locator) =>
  locator.evaluate(
    (element) => (element.getRootNode() as Document | ShadowRoot).activeElement === element,
  );

/**
 * Presses Tab until this element has the focus, as a person without a mouse does. Fails when it
 * cannot be reached.
 */
export async function tabTo(page: Page, target: Locator, presses = 80) {
  await target.waitFor({ timeout: PAGE_TIMEOUT_MS });
  for (let press = 0; press < presses; press += 1) {
    if (await isFocused(target)) {
      return;
    }
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab does not reach ${target}`);
}

/**
 * Presses Enter on a button, checks that focus moves into the dialog and stays there, closes it
 * with Escape, and checks that focus is back on the button.
 */
export async function expectFocusReturns(page: Page, trigger: Locator, title: string) {
  await trigger.focus();
  await page.keyboard.press("Enter");
  const dialog = page
    .getByRole("dialog", { name: title })
    .or(page.getByRole("alertdialog", { name: title }));
  await expectDialogReturnsFocus(page, dialog, trigger);
}

/** The same for a dialog that is opening: closing it gives focus back to `trigger`. */
export async function expectDialogReturnsFocus(page: Page, dialog: Locator, trigger: Locator) {
  await dialog.waitFor();
  await expect.poll(() => hasFocusInside(dialog)).toBe(true);
  // Focus stays in the dialog, however far a person tabs.
  for (let press = 0; press < 25; press += 1) {
    await page.keyboard.press("Tab");
  }
  expect(await hasFocusInside(dialog)).toBe(true);
  await page.keyboard.press("Escape");
  // On a button with a tooltip, the first Escape only closes the tooltip.
  await dialog.waitFor({ state: "hidden", timeout: 1_000 }).catch(async () => {
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
  });
  await expect.poll(() => isFocused(trigger)).toBe(true);
}

/** This control is inside the window, or scrolls into it, and nothing lies over it. */
export async function expectReachable(page: Page, control: Locator) {
  await control.waitFor({ timeout: PAGE_TIMEOUT_MS });
  await control.scrollIntoViewIfNeeded();
  await expectInsideWindow(page, control);
  const covered = await control.evaluate((element) => {
    const { left, right, top, bottom } = element.getBoundingClientRect();
    const middle = (top + bottom) / 2;
    // The document only names the element that holds a shadow root, such as the file tree's.
    const root = element.getRootNode() as Document | ShadowRoot;
    return [left + 4, (left + right) / 2, right - 4]
      .map((x) => root.elementFromPoint(x, middle))
      .filter((hit) => !hit || !element.contains(hit))
      .map((hit) => hit?.outerHTML.slice(0, 200) ?? "nothing");
  });
  expect(covered).toEqual([]);
}

/**
 * Starts to note what a screen reader is told: each text that shows up in a live region that was
 * already on the page. Ask what was heard with the function it returns. Start again after a page
 * loads.
 */
export async function recordAnnouncements(page: Page) {
  await page.evaluate(() => {
    const live = "[aria-live=polite], [aria-live=assertive], [role=status], [role=alert], output";
    const heard: string[] = [];
    Object.assign(window, { e2eHeard: heard });
    new MutationObserver((changes) => {
      for (const { target, addedNodes } of changes) {
        const element = target instanceof Element ? target : target.parentElement;
        // An alert is read when it is added. Any other region has to be there before its text.
        const alerts = [...addedNodes].filter(
          (node) => node instanceof Element && node.closest("[role=alert]"),
        );
        const region = element?.closest(live);
        for (const spoken of region ? [region] : alerts) {
          heard.push(spoken.textContent ?? "");
        }
        for (const node of addedNodes) {
          if (node instanceof Element) {
            heard.push(
              ...[...node.querySelectorAll("[role=alert]")].map((alert) => alert.textContent ?? ""),
            );
          }
        }
      }
    }).observe(document.body, { childList: true, characterData: true, subtree: true });
  });
  return async function expectHeard(text: string) {
    await expect
      .poll(
        () =>
          page.evaluate(
            (wanted) =>
              (window as unknown as { e2eHeard: string[] }).e2eHeard.some((spoken) =>
                spoken.includes(wanted),
              ),
            text,
          ),
        { timeout: PAGE_TIMEOUT_MS, message: `Nothing told a screen reader: ${text}` },
      )
      .toBe(true);
  };
}
