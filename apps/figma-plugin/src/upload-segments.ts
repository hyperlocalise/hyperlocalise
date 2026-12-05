import { mintPatternKey } from "./key-naming";
import type { FigmaSegment } from "./plugin-messages";
import { normalizeSegmentText } from "./segment-normalize";
import type { UploadOptions } from "./upload-options";

/** One text layer as Upload sees it; read from the canvas by the sandbox. */
export type UploadCandidate = {
  nodeId: string;
  /** Source text: the layer's text, or its plural forms as an ICU message. */
  text: string;
  /** Text the character limit is measured on; the `other` form for plurals. */
  limitText?: string;
  existingKey: string | null;
  hidden: boolean;
  locked: boolean;
  layerName: string;
  frameName: string | null;
  pageName: string;
};

export type UploadSegmentStats = {
  skippedHidden: number;
  skippedLocked: number;
  skippedUntranslatable: number;
  /** Layers that share a string with another layer's identical text. */
  merged: number;
  /** Layers that carried a copied key with different text and got a key of their own. */
  rekeyed: number;
};

export type UploadSegmentsResult = {
  segments: FigmaSegment[];
  /** Keys to write onto layers: new layers and re-keyed copies. */
  stamps: Array<{ nodeId: string; key: string }>;
  stats: UploadSegmentStats;
};

export function emptyUploadStats(): UploadSegmentStats {
  return { skippedHidden: 0, skippedLocked: 0, skippedUntranslatable: 0, merged: 0, rekeyed: 0 };
}

const MAX_CONTEXT_LENGTH = 1_000;

/** Prices, numbers and symbols have nothing to translate; `#Layer` opts a layer out. */
export function isUntranslatable(candidate: Pick<UploadCandidate, "text" | "layerName">) {
  return candidate.layerName.trim().startsWith("#") || !/\p{L}/u.test(candidate.text);
}

/** Figma names new text layers after their text, which adds nothing to the context. */
export function layerContext(candidate: UploadCandidate): string {
  const layer = candidate.layerName.trim();
  const showsText = normalizeSegmentText(layer) === normalizeSegmentText(candidate.text);
  return [candidate.pageName, candidate.frameName, showsText ? null : layer]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" › ")
    .slice(0, MAX_CONTEXT_LENGTH);
}

export function maxLengthFor(text: string, percent: number | null): number | undefined {
  if (percent == null) {
    return undefined;
  }
  const length = Array.from(normalizeSegmentText(text)).length;
  return length > 0 ? Math.max(1, Math.ceil((length * percent) / 100)) : undefined;
}

/**
 * Picks the layers to upload and the key each one carries.
 *
 * - Hidden, locked and untranslatable layers are skipped when the options say so.
 * - A key seen on layers with different text was copied with the layer (Figma duplicates
 *   keep plugin data); later layers get a key of their own.
 * - New layers get a readable key from the pattern, or a random id.
 * - With `mergeDuplicates`, identical texts upload once. Other layers keep their own keys;
 *   Apply finds their translation by source text.
 */
export function buildUploadSegments(
  candidates: UploadCandidate[],
  options: UploadOptions,
  deps: { usedKeys: Set<string>; mintRandomKey: () => string },
): UploadSegmentsResult {
  const stats = emptyUploadStats();
  const stamps: UploadSegmentsResult["stamps"] = [];
  const textByKey = new Map<string, string>();
  const keyed: Array<{ candidate: UploadCandidate; key: string; norm: string }> = [];

  const mintKey = (candidate: UploadCandidate) => {
    const readable =
      options.keyNaming === "pattern"
        ? mintPatternKey(
            options.keyPattern,
            {
              page: candidate.pageName,
              frame: candidate.frameName,
              element: candidate.layerName,
            },
            options.keyCase,
            deps.usedKeys,
          )
        : null;
    if (readable) {
      return readable;
    }
    let key = deps.mintRandomKey();
    while (deps.usedKeys.has(key)) {
      key = deps.mintRandomKey();
    }
    deps.usedKeys.add(key);
    return key;
  };

  for (const candidate of candidates) {
    const norm = normalizeSegmentText(candidate.text);
    if (!norm) {
      continue;
    }
    if (options.skipHidden && candidate.hidden) {
      stats.skippedHidden += 1;
      continue;
    }
    if (options.skipLocked && candidate.locked) {
      stats.skippedLocked += 1;
      continue;
    }
    if (options.skipUntranslatable && isUntranslatable(candidate)) {
      stats.skippedUntranslatable += 1;
      continue;
    }

    let key = candidate.existingKey;
    if (key && textByKey.has(key) && textByKey.get(key) !== norm) {
      key = null;
      stats.rekeyed += 1;
    }
    if (!key) {
      key = mintKey(candidate);
      stamps.push({ nodeId: candidate.nodeId, key });
    }
    textByKey.set(key, norm);
    keyed.push({ candidate, key, norm });
  }

  // One segment per key; with merging, one per text, under the first key in sort order so
  // the choice holds across uploads.
  const groups = new Map<string, typeof keyed>();
  for (const entry of keyed) {
    const groupId = options.mergeDuplicates ? `text:${entry.norm}` : `key:${entry.key}`;
    const group = groups.get(groupId);
    if (group) {
      group.push(entry);
    } else {
      groups.set(groupId, [entry]);
    }
  }

  const segments: FigmaSegment[] = [];
  for (const group of groups.values()) {
    const keys = [...new Set(group.map((entry) => entry.key))].sort();
    const chosen = group.find((entry) => entry.key === keys[0])!;
    stats.merged += keys.length - 1;
    const context = options.layerContext ? layerContext(chosen.candidate) : "";
    const maxLength = maxLengthFor(
      chosen.candidate.limitText ?? chosen.candidate.text,
      options.maxLengthPercent,
    );
    segments.push({
      key: chosen.key,
      nodeId: chosen.candidate.nodeId,
      regionIndex: 0,
      text: chosen.norm,
      ...(context ? { context } : {}),
      ...(maxLength ? { maxLength } : {}),
    });
  }

  return { segments, stamps, stats };
}
