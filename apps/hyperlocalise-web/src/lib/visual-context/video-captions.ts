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
import type { HtmlPreviewStringLookup } from "@/lib/visual-context/html-preview-text";
import type { ProjectCaptureVideoCue } from "@/lib/visual-context/project-captures.types";

/** Which text plays as captions over a recording. */
export type VideoCaptionMode = "target" | "source" | "off";

export type VideoCaptionLine = { key: string; text: string; locale: string; isActive: boolean };

/**
 * The string's video captures: those whose recording shows it and those its file captions, in
 * the order go-svc lists them. A default-branch capture the branch has its own version of is
 * dropped.
 */
export function listVideoCaptures(
  assets: readonly ContentEditorVisualContextAsset[] | undefined,
): ContentEditorVisualContextAsset[] {
  const seen = new Set<string>();
  return (assets ?? []).filter((asset) => {
    if (asset.mediaType !== "video") return false;
    if (asset.occurrences.length === 0 && !asset.captionSourcePath) return false;
    const { width, height } = asset.viewport;
    const identity = [asset.source, asset.screenId, asset.locale, width, height, asset.variant];
    const id = identity.join("\u0000");
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

/** The cues on screen at a time. Cues can overlap; a cue has left at its end time. */
export function videoCuesAt(cues: readonly ProjectCaptureVideoCue[], timeMs: number) {
  return cues.filter((cue) => cue.startMs <= timeMs && timeMs < cue.endMs);
}

const CUE_TAG = /<\/?(?:c|i|b|u|ruby|rt|v|lang|font)(?:[.\s][^<>]*)?>|<\d[\d:.]*>/gi;
const CUE_ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&nbsp;": "\u00a0",
  "&lrm;": "\u200e",
  "&rlm;": "\u200f",
  "&amp;": "&",
};

/** A cue's text as a player shows it, without SubRip and WebVTT styling tags. */
export function plainCueText(text: string) {
  return text
    .replace(CUE_TAG, "")
    .replace(/&(?:lt|gt|nbsp|lrm|rlm|amp);/g, (entity) => CUE_ENTITIES[entity] ?? entity)
    .trim();
}

/**
 * The text of each cue on screen. The string being edited shows its draft, other loaded
 * strings their current text and the rest their saved translation. A cue without a translation
 * shows the source. Cues are told apart by key: two that say the same thing in the source keep
 * their own translations.
 */
export function videoCaptionLines(input: {
  cues: readonly ProjectCaptureVideoCue[];
  /** The caption file. */
  sourcePath: string;
  mode: VideoCaptionMode;
  /** The key of the string being edited, when it is one of this file's cues. */
  activeKey: string | null;
  sourceText: string;
  targetText: string;
  sourceLocale: string;
  targetLocale: string;
  lookup?: HtmlPreviewStringLookup;
}): VideoCaptionLine[] {
  if (input.mode === "off") return [];
  return input.cues.flatMap((cue) => {
    const isActive = cue.key === input.activeKey;
    const loaded = isActive
      ? { sourceText: input.sourceText, targetText: input.targetText }
      : input.lookup?.(cue.key, input.sourcePath);
    const target =
      input.mode === "target" ? plainCueText(loaded?.targetText ?? cue.targetText ?? "") : "";
    const text = target || plainCueText(loaded?.sourceText ?? cue.sourceText);
    if (!text) return [];
    return [
      { key: cue.key, text, isActive, locale: target ? input.targetLocale : input.sourceLocale },
    ];
  });
}

/** `m:ss.t`, or `h:mm:ss.t` from an hour on. The tenth is left out when it is zero. */
export function formatVideoTime(ms: number) {
  const tenths = Math.max(0, Math.floor(ms / 100));
  const seconds = Math.floor(tenths / 10);
  const pad = (value: number) => String(value).padStart(2, "0");
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds / 60) % 60;
  const head = hours > 0 ? `${hours}:${pad(minutes)}` : `${minutes}`;
  const tenth = tenths % 10;
  return `${head}:${pad(seconds % 60)}${tenth ? `.${tenth}` : ""}`;
}

/** Reads `ss`, `m:ss` or `h:mm:ss`, each with an optional fraction. Null when it is not a time. */
export function parseVideoTime(value: string): number | null {
  const match = /^(?:(?:(\d{1,2}):)?(\d{1,3}):)?(\d{1,5}(?:[.,]\d{1,3})?)$/.exec(value.trim());
  if (!match) return null;
  const [, hours, minutes, seconds] = match;
  const parsedSeconds = Number((seconds ?? "").replace(",", "."));
  if (minutes !== undefined && parsedSeconds >= 60) return null;
  return Math.round((Number(hours ?? 0) * 3600 + Number(minutes ?? 0) * 60 + parsedSeconds) * 1000);
}
