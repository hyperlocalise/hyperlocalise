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
import styles from "./compare-matrix.module.css";

const FLIGHT_MS = 900;
/** What the words shrink to when they arrive: the size of a mark in a cell. */
const LANDED_PX = 34;

/** The last part of the way, in which the words give way to the mark they become. */
const FADE_SHARE = 0.12;

const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const between = (from: number, to: number, t: number) => from + (to - from) * t;

/** A short way takes less time than a long one, but never so little that the page blurs past. */
const glideMs = (distance: number) => Math.min(1400, 500 + Math.abs(distance) * 0.25);

/** Runs `letGo` once somebody moves the page themselves. Returns a function that stops listening. */
function onOwnScroll(letGo: () => void) {
  const events = ["wheel", "touchmove", "pointerdown", "keydown"] as const;
  for (const event of events) {
    window.addEventListener(event, letGo, { passive: true });
  }
  return () => {
    for (const event of events) {
      window.removeEventListener(event, letGo);
    }
  };
}

export function prefersReducedMotion() {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

type Flight = {
  text: string;
  from: DOMRect;
  /** Read on every frame, because the page moves under the words while they fly. */
  target: () => Element | null;
  /** Where the page should be when the words land. */
  scrollGoal?: () => number;
  /** Time the page takes to get there. The words wait, then land as it stops. */
  scrollMs?: number;
  onLand: () => void;
};

/**
 * Lets words fall from where they were typed into the cell that answers them, and takes the page
 * there. Scrolling by hand takes the page back at once. Returns a function that stops it.
 */
export function flyWords({
  text,
  from,
  target,
  scrollGoal,
  scrollMs = scrollGoal ? glideMs(scrollGoal() - window.scrollY) : 0,
  onLand,
}: Flight): () => void {
  if (prefersReducedMotion()) {
    if (scrollGoal) {
      window.scrollTo({ top: scrollGoal(), behavior: "instant" });
    }
    onLand();
    return () => {};
  }

  const card = document.createElement("div");
  card.className = styles.flight ?? "";
  card.setAttribute("aria-hidden", "true");
  card.textContent = text;
  card.style.maxWidth = `${Math.min(from.width, 320)}px`;
  document.body.append(card);
  const size = card.getBoundingClientRect();

  const startScroll = window.scrollY;
  const startTime = performance.now();
  const duration = Math.max(FLIGHT_MS, scrollGoal ? scrollMs : 0);
  let scrolling = Boolean(scrollGoal);
  let frame = 0;

  const stopListening = onOwnScroll(() => {
    scrolling = false;
  });
  const stop = () => {
    cancelAnimationFrame(frame);
    card.remove();
    stopListening();
  };

  const step = (now: number) => {
    const elapsed = Math.max(0, now - startTime);
    if (scrolling && scrollGoal) {
      const progress = easeInOut(Math.min(1, elapsed / scrollMs));
      window.scrollTo({
        top: between(startScroll, scrollGoal(), progress),
        behavior: "instant",
      });
    }

    const cell = target()?.getBoundingClientRect();
    const t = easeInOut(Math.min(1, Math.max(0, elapsed - (duration - FLIGHT_MS)) / FLIGHT_MS));
    const startX = from.left + from.width / 2;
    const startY = from.top + from.height / 2;
    const x = between(startX, cell ? cell.left + cell.width / 2 : startX, t);
    const y = between(startY, cell ? cell.top + cell.height / 2 : startY, t);
    const scale = between(1, LANDED_PX / size.width, t);
    card.style.transform = `translate(${x - size.width / 2}px, ${y - size.height / 2}px) scale(${scale})`;
    card.style.opacity = String(Math.min(1, (1 - t) / FADE_SHARE));

    if (elapsed < duration) {
      frame = requestAnimationFrame(step);
      return;
    }
    stop();
    onLand();
  };
  step(startTime);
  return stop;
}

/** Takes the page to a place that may still move, with the same feel as `flyWords`. */
export function glideTo(goal: () => number): () => void {
  if (prefersReducedMotion()) {
    window.scrollTo({ top: goal(), behavior: "instant" });
    return () => {};
  }
  const start = window.scrollY;
  const duration = glideMs(goal() - start);
  const startTime = performance.now();
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    stopListening();
  };
  const stopListening = onOwnScroll(stop);
  const step = (now: number) => {
    const t = Math.min(1, Math.max(0, now - startTime) / duration);
    window.scrollTo({ top: between(start, goal(), easeInOut(t)), behavior: "instant" });
    if (t < 1) {
      frame = requestAnimationFrame(step);
    } else {
      stop();
    }
  };
  step(startTime);
  return stop;
}
