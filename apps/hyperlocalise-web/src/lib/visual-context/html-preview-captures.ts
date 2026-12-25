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
import type { ContentEditorVisualContextAsset } from "@/packages/strings/describing-strings/visual-context";

/**
 * The HTML captures that show a string, grouped by screen (a Storybook story, a page
 * uploaded by hand), for the Content Editor's rendered preview.
 */
export type HtmlPreviewScreen = {
  key: string;
  title: string;
  screenId: string;
  /** One per captured viewport, variant and locale, narrowest viewport first. */
  captures: ContentEditorVisualContextAsset[];
};

/** Where the preview is: a screen and one of its captures. */
export type HtmlPreviewChoice = { screenKey: string; captureId: string };

export function htmlPreviewViewportLabel(
  capture: Pick<ContentEditorVisualContextAsset, "viewport">,
) {
  return `${capture.viewport.width}×${capture.viewport.height}`;
}

/** The nodes of a capture that show the string. */
export function htmlPreviewActiveNodeIds(capture: ContentEditorVisualContextAsset) {
  return new Set(
    capture.occurrences.flatMap((occurrence) =>
      occurrence.kind === "html_node" && occurrence.nodeId ? [occurrence.nodeId] : [],
    ),
  );
}

function identity(capture: ContentEditorVisualContextAsset) {
  return [
    capture.source,
    capture.screenId,
    capture.locale,
    capture.viewport.width,
    capture.viewport.height,
    capture.variant,
  ].join("\u0000");
}

/**
 * Groups the string's HTML captures by screen, in the order go-svc lists them (the branch's
 * own first). A default-branch capture with the same identity as a branch one is dropped:
 * the branch's capture replaces it.
 */
export function groupHtmlPreviewScreens(
  assets: readonly ContentEditorVisualContextAsset[] | undefined,
): HtmlPreviewScreen[] {
  const seen = new Set<string>();
  const screens = new Map<string, HtmlPreviewScreen>();
  for (const asset of assets ?? []) {
    if (asset.mediaType !== "html" || htmlPreviewActiveNodeIds(asset).size === 0) continue;
    const id = identity(asset);
    if (seen.has(id)) continue;
    seen.add(id);
    const key = `${asset.source}\u0000${asset.screenId}`;
    let screen = screens.get(key);
    if (!screen) {
      screen = {
        key,
        title: asset.title?.trim() || asset.screenId,
        screenId: asset.screenId,
        captures: [],
      };
      screens.set(key, screen);
    }
    screen.captures.push(asset);
  }
  for (const screen of screens.values()) {
    screen.captures.sort(
      (a, b) =>
        a.viewport.width - b.viewport.width ||
        a.viewport.height - b.viewport.height ||
        (a.variant === b.variant
          ? 0
          : a.variant === "default"
            ? -1
            : b.variant === "default"
              ? 1
              : a.variant.localeCompare(b.variant)) ||
        a.locale.localeCompare(b.locale),
    );
  }
  return [...screens.values()];
}

/**
 * The capture a choice lands on. A screen that is gone falls back to the first; a capture
 * that is gone, as when switching screens, keeps the viewport the reviewer had when the new
 * screen has it.
 */
export function resolveHtmlPreviewChoice(
  screens: readonly HtmlPreviewScreen[],
  choice: HtmlPreviewChoice | null,
  previousViewport?: string,
): { screen: HtmlPreviewScreen; capture: ContentEditorVisualContextAsset } | null {
  const screen = screens.find((candidate) => candidate.key === choice?.screenKey) ?? screens[0];
  if (!screen) return null;
  const capture =
    screen.captures.find((candidate) => candidate.captureId === choice?.captureId) ??
    (previousViewport
      ? screen.captures.find(
          (candidate) => htmlPreviewViewportLabel(candidate) === previousViewport,
        )
      : undefined) ??
    screen.captures[0];
  return capture ? { screen, capture } : null;
}

/** A capture's label among its screen's: the viewport, and variant or locale when they differ. */
export function htmlPreviewCaptureLabel(
  screen: HtmlPreviewScreen,
  capture: ContentEditorVisualContextAsset,
) {
  const parts = [htmlPreviewViewportLabel(capture)];
  if (new Set(screen.captures.map((candidate) => candidate.variant)).size > 1)
    parts.push(capture.variant);
  if (new Set(screen.captures.map((candidate) => candidate.locale)).size > 1)
    parts.push(capture.locale);
  return parts.join(" · ");
}
