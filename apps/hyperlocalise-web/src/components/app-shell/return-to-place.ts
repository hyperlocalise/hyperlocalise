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
import { pagePathOf, type PageVisit } from "./store/trail-store";

/** How long a list may take to load before its old place is given up. */
const LOAD_LIMIT_MS = 3000;
/** Rows can still change height for a moment after the place is reached. */
const SETTLE_MS = 300;

const PERSON_MOVES = ["wheel", "touchstart", "pointerdown", "keydown"] as const;

function scrollArea() {
  return document.querySelector<HTMLElement>("[data-page-scroll]");
}

/** A list whose rows have no such tag puts `data-list-row` with the item's id on them. */
const ROWS = "[data-list-row], [data-inbox-row], tr, li, article, [role=row], [role=listitem]";

/** The link that opened the page someone comes back from, or a page above that one. */
function findOpenedLink(area: HTMLElement, leftFor: string) {
  let best: { link: HTMLAnchorElement; length: number } | null = null;
  for (const link of area.querySelectorAll<HTMLAnchorElement>("a[href]")) {
    const path = pagePathOf(link.pathname);
    const leadsThere = leftFor === path || leftFor.startsWith(`${path}/`);
    if (leadsThere && path.length > (best?.length ?? 0)) best = { link, length: path.length };
  }
  return best?.link ?? null;
}

/** Brings a row into view in lists that scroll inside the page, such as the columns of a board. */
function showInInnerLists(link: HTMLElement, area: HTMLElement) {
  for (let list = link.parentElement; list && list !== area; list = list.parentElement) {
    if (list.scrollHeight <= list.clientHeight && list.scrollWidth <= list.clientWidth) continue;
    const frame = list.getBoundingClientRect();
    const row = link.getBoundingClientRect();
    if (row.top < frame.top || row.bottom > frame.bottom) {
      list.scrollTop += (row.top + row.bottom - frame.top - frame.bottom) / 2;
    }
    if (row.left < frame.left || row.right > frame.right) {
      list.scrollLeft += (row.left + row.right - frame.left - frame.right) / 2;
    }
  }
}

/**
 * Scrolls the page to where it was left while its rows load, then marks and focuses the row that
 * was opened. Stops as soon as the person scrolls, clicks or types. Returns a function that stops it.
 */
export function returnToPlace({ scrollTop, leftFor }: PageVisit, onDone: () => void) {
  const startedAt = performance.now();
  let reachedAt: number | null = null;
  let link: HTMLAnchorElement | null = null;
  let frame = 0;

  const stop = () => {
    cancelAnimationFrame(frame);
    for (const move of PERSON_MOVES) window.removeEventListener(move, stop, { capture: true });
    onDone();
  };

  const step = () => {
    const now = performance.now();
    const area = scrollArea();
    if (area) {
      if (Math.abs(area.scrollTop - scrollTop) > 1) area.scrollTop = scrollTop;
      const isReached = Math.abs(area.scrollTop - scrollTop) <= 1;
      reachedAt = isReached ? (reachedAt ?? now) : null;

      if (isReached && leftFor && !link?.isConnected) {
        link = findOpenedLink(area, leftFor);
        if (link) {
          showInInnerLists(link, area);
          // A page or dialog that took the focus itself keeps it.
          if (document.activeElement === document.body) link.focus({ preventScroll: true });
          const row = link.closest<HTMLElement>(ROWS);
          row?.setAttribute("data-came-back", "");
          row?.addEventListener("animationend", () => row.removeAttribute("data-came-back"), {
            once: true,
          });
        }
      }
    }
    const isSettled =
      reachedAt !== null && now - reachedAt > SETTLE_MS && (!leftFor || link?.isConnected);
    if (isSettled || now - startedAt > LOAD_LIMIT_MS) {
      stop();
      return;
    }
    frame = requestAnimationFrame(step);
  };

  for (const move of PERSON_MOVES) {
    window.addEventListener(move, stop, { capture: true, passive: true });
  }
  frame = requestAnimationFrame(step);
  return stop;
}
