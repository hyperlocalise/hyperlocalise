import type { Box } from "./types";

/**
 * A whole-page screenshot is several pictures of the window, scrolled down between them.
 * Headers that stick to the window are hidden after the first one, or they would be in each.
 */

let startScroll: { x: number; y: number } | null = null;
let hidden: { element: HTMLElement; style: string | null }[] = [];

function nextPaint(): Promise<void> {
  return new Promise((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

function hideStuckElements() {
  for (const element of document.querySelectorAll<HTMLElement>("body *")) {
    const position = getComputedStyle(element).position;
    if (position !== "fixed" && position !== "sticky") continue;
    hidden.push({ element, style: element.getAttribute("style") });
    element.style.setProperty("visibility", "hidden", "important");
  }
}

/** Scrolls to `y` and says where the window ended up, which is less at the end of the page. */
export async function prepareTile(y: number, first: boolean): Promise<{ y: number }> {
  startScroll ??= { x: scrollX, y: scrollY };
  if (!first && hidden.length === 0) hideStuckElements();
  scrollTo({ left: 0, top: y, behavior: "instant" });
  await nextPaint();
  return { y: scrollY };
}

/** Puts the page back as it was. */
export function restoreTiles(): void {
  for (const { element, style } of hidden) {
    // Chrome writes the attribute only when it is read; removing it unwritten leaves style="".
    element.setAttribute("style", style ?? "");
    if (style === null) element.removeAttribute("style");
  }
  hidden = [];
  if (startScroll) scrollTo({ left: startScroll.x, top: startScroll.y, behavior: "instant" });
  startScroll = null;
}

/** The window's part of the page. */
export function covered(): Box {
  return { x: scrollX, y: scrollY, width: innerWidth, height: innerHeight };
}
