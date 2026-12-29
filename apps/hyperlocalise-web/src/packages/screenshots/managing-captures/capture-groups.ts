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
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";

/**
 * One screen (a Storybook story, a page uploaded by hand) with every viewport, variant and
 * locale it was captured at.
 */
export type ProjectCaptureGroup = {
  key: string;
  title: string;
  screenId: string;
  sourceInstance: string;
  source: ProjectCapture["source"];
  captures: ProjectCapture[];
  viewports: string[];
  variants: string[];
  locales: string[];
  unresolvedCount: number;
  failureCount: number;
};

export type ProjectCaptureChoice = { viewport: string; variant: string; locale: string };

export function captureViewportLabel(capture: Pick<ProjectCapture, "viewport">) {
  return `${capture.viewport.width}×${capture.viewport.height}`;
}

function compareViewports(a: string, b: string) {
  const [aw = 0, ah = 0] = a.split("×").map(Number);
  const [bw = 0, bh = 0] = b.split("×").map(Number);
  return aw - bw || ah - bh;
}

function compareVariants(a: string, b: string) {
  if (a === b) return 0;
  if (a === "default") return -1;
  if (b === "default") return 1;
  return a.localeCompare(b);
}

/** Groups captures by screen, keeping the list's order of first appearance. */
export function groupProjectCaptures(captures: ProjectCapture[]): ProjectCaptureGroup[] {
  const groups = new Map<string, ProjectCaptureGroup>();
  for (const capture of captures) {
    // A branch capture and the main capture it would hide are never both listed, so a
    // screen's captures share a branch except for main ones the branch does not override.
    const key = `${capture.sourceInstance}\u0000${capture.screenId}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        key,
        title: capture.title?.trim() || capture.screenId,
        screenId: capture.screenId,
        sourceInstance: capture.sourceInstance,
        source: capture.source,
        captures: [],
        viewports: [],
        variants: [],
        locales: [],
        unresolvedCount: 0,
        failureCount: 0,
      };
      groups.set(key, group);
    }
    group.captures.push(capture);
    if (!group.title || group.title === group.screenId) {
      group.title = capture.title?.trim() || group.title;
    }
    group.unresolvedCount += capture.latest?.unresolvedCount ?? 0;
    if (capture.failure) group.failureCount += 1;
  }
  for (const group of groups.values()) {
    group.viewports = [...new Set(group.captures.map(captureViewportLabel))].sort(compareViewports);
    group.variants = [...new Set(group.captures.map((capture) => capture.variant))].sort(
      compareVariants,
    );
    group.locales = [...new Set(group.captures.map((capture) => capture.locale))].sort();
  }
  return [...groups.values()];
}

export function defaultCaptureChoice(group: ProjectCaptureGroup): ProjectCaptureChoice {
  return {
    viewport: group.viewports[0] ?? "",
    variant: group.variants[0] ?? "default",
    locale: group.locales[0] ?? "",
  };
}

/**
 * The capture for a choice. When the exact combination was not captured, the closest one
 * that keeps the field just changed wins, so switching a viewport never lands on nothing.
 */
export function selectCapture(
  group: ProjectCaptureGroup,
  choice: ProjectCaptureChoice,
  changed: keyof ProjectCaptureChoice = "viewport",
): ProjectCapture | null {
  const score = (capture: ProjectCapture) =>
    (captureViewportLabel(capture) === choice.viewport ? 1 : 0) +
    (capture.variant === choice.variant ? 1 : 0) +
    (capture.locale === choice.locale ? 1 : 0);
  const keeps = (capture: ProjectCapture) =>
    changed === "viewport"
      ? captureViewportLabel(capture) === choice.viewport
      : changed === "variant"
        ? capture.variant === choice.variant
        : capture.locale === choice.locale;
  let best: ProjectCapture | null = null;
  for (const capture of group.captures) {
    if (!keeps(capture)) continue;
    if (!best || score(capture) > score(best)) best = capture;
  }
  return best ?? group.captures[0] ?? null;
}

export function captureChoiceOf(capture: ProjectCapture): ProjectCaptureChoice {
  return {
    viewport: captureViewportLabel(capture),
    variant: capture.variant,
    locale: capture.locale,
  };
}

/** What people should see first: a refused upload, then a place without a string, then the cover. */
export function firstCaptureToShow(captures: ProjectCapture[], coverId: string) {
  return (
    captures.find((capture) => capture.failure) ??
    captures.find((capture) => (capture.latest?.unresolvedCount ?? 0) > 0) ??
    captures.find((capture) => capture.id === coverId) ??
    captures[0] ??
    null
  );
}
