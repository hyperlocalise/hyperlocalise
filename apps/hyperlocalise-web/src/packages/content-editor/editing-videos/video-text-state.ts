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
import type { VideoTextElement } from "@/lib/projects/files/video-refinements";
import {
  longerThanOriginal,
  type ImageTextState,
} from "@/packages/content-editor/editing-images/image-text-state";

/**
 * Where the wording of one text stands against the translated video. Nobody reads that video again,
 * so this never says whether its words match.
 */
export function videoTextState(
  element: VideoTextElement,
): Extract<ImageTextState, "outdated" | "unchecked" | "adapted"> {
  const { text, replacement, keepOriginal, madeWith } = element;
  const isChosen = keepOriginal || replacement.trim() !== "";
  const isInVideo = madeWith
    ? madeWith.text === text &&
      madeWith.keepOriginal === keepOriginal &&
      (keepOriginal || madeWith.replacement === replacement)
    : !isChosen;
  if (!isInVideo) return "outdated";
  return isChosen ? "unchecked" : "adapted";
}

/** How much longer the translation is than the original, or null when it should fit. */
export function videoTextLonger({ text, replacement, keepOriginal }: VideoTextElement) {
  return keepOriginal ? null : longerThanOriginal(text, replacement);
}

export function inTimeOrder(elements: VideoTextElement[]) {
  return elements.toSorted((a, b) => a.timestamp - b.timestamp);
}

/** How far from the moment a text was found its frame still fits the picture, in seconds. */
const SAME_MOMENT_SECONDS = 0.15;

export function isAtMoment(element: VideoTextElement, time: number) {
  return Math.abs(element.timestamp - time) <= SAME_MOMENT_SECONDS;
}

/** Texts that were found at one moment, which share a mark on the timeline. */
export type VideoMoment = { timestamp: number; first: number; elements: VideoTextElement[] };

/** The moments of a video in time order. `first` is the place of its first text in the list. */
export function videoMoments(elements: VideoTextElement[]): VideoMoment[] {
  const moments: VideoMoment[] = [];
  elements.forEach((element, index) => {
    const last = moments.at(-1);
    if (last && element.timestamp - last.timestamp <= SAME_MOMENT_SECONDS) {
      last.elements.push(element);
    } else {
      moments.push({ timestamp: element.timestamp, first: index, elements: [element] });
    }
  });
  return moments;
}

/**
 * The line of each mark, so that marks closer than `gap` (a part of the whole length) don't cover
 * each other. After `lines` lines they start at the top again.
 */
export function markLines(positions: number[], gap: number, lines: number): number[] {
  const ends: number[] = [];
  return positions.map((position) => {
    let line = ends.findIndex((end) => position - end >= gap);
    if (line < 0) line = ends.length < lines ? ends.length : ends.indexOf(Math.min(...ends));
    ends[line] = position;
    return line;
  });
}
