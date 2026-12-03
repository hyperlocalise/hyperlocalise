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
import type { ProjectSourceStringEntry } from "@/api/routes/project/project.schema";

import type { FigmaDesignSegment } from "./types";

/**
 * Context, character limits and labels from a Figma plugin upload. The uploaded file stays a
 * flat `figma.k.* → text` map, which Apply and the locale status read, so this rides along in
 * the stored file's metadata and ingest puts it on the keys.
 */
export const FIGMA_KEY_METADATA_FIELD = "figmaKeyMetadata";

export type FigmaKeyMetadata = {
  entries: Record<string, { context?: string; maxLength?: number }>;
  tags: string[];
};

const MAX_CONTEXT_LENGTH = 2_000;
const MAX_TAGS = 20;
const TAG_PATTERN = /^[\p{L}\p{N}_-]{1,64}$/u;

export function isFigmaPluginSourcePath(sourcePath: string): boolean {
  return sourcePath.startsWith("figma/files/");
}

/** Metadata for the keys in `translationFile`; null when there is nothing to keep. */
export function buildFigmaKeyMetadata(
  segments: readonly FigmaDesignSegment[],
  translationFile: Record<string, string>,
  tags: readonly string[] = [],
): FigmaKeyMetadata | null {
  const entries: FigmaKeyMetadata["entries"] = {};
  for (const segment of segments) {
    if (!(segment.key in translationFile) || entries[segment.key]) {
      continue;
    }
    const context = segment.context?.trim().slice(0, MAX_CONTEXT_LENGTH);
    const maxLength =
      segment.maxLength != null && segment.maxLength > 0 ? Math.trunc(segment.maxLength) : 0;
    if (context || maxLength > 0) {
      entries[segment.key] = {
        ...(context ? { context } : {}),
        ...(maxLength > 0 ? { maxLength } : {}),
      };
    }
  }
  const cleanTags = normalizeFigmaTags(tags);
  if (Object.keys(entries).length === 0 && cleanTags.length === 0) {
    return null;
  }
  return { entries, tags: cleanTags };
}

export function normalizeFigmaTags(tags: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const tag of tags) {
    if (typeof tag !== "string") {
      continue;
    }
    const trimmed = tag.trim();
    if (!TAG_PATTERN.test(trimmed) || seen.has(trimmed)) {
      continue;
    }
    seen.add(trimmed);
    out.push(trimmed);
    if (out.length >= MAX_TAGS) {
      break;
    }
  }
  return out;
}

/** Reads metadata written by `buildFigmaKeyMetadata`; anything malformed is dropped. */
export function parseFigmaKeyMetadata(storedFileMetadata: unknown): FigmaKeyMetadata | null {
  if (!storedFileMetadata || typeof storedFileMetadata !== "object") {
    return null;
  }
  const raw = (storedFileMetadata as Record<string, unknown>)[FIGMA_KEY_METADATA_FIELD];
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const candidate = raw as { entries?: unknown; tags?: unknown };
  const entries: FigmaKeyMetadata["entries"] = {};
  if (candidate.entries && typeof candidate.entries === "object") {
    for (const [key, value] of Object.entries(candidate.entries as Record<string, unknown>)) {
      if (!value || typeof value !== "object") {
        continue;
      }
      const record = value as { context?: unknown; maxLength?: unknown };
      const context =
        typeof record.context === "string"
          ? record.context.trim().slice(0, MAX_CONTEXT_LENGTH)
          : "";
      const maxLength =
        typeof record.maxLength === "number" &&
        Number.isInteger(record.maxLength) &&
        record.maxLength > 0 &&
        record.maxLength <= 100_000
          ? record.maxLength
          : 0;
      if (context || maxLength > 0) {
        entries[key] = {
          ...(context ? { context } : {}),
          ...(maxLength > 0 ? { maxLength } : {}),
        };
      }
    }
  }
  const tags = Array.isArray(candidate.tags) ? normalizeFigmaTags(candidate.tags) : [];
  return { entries, tags };
}

/** Puts context and character limits on the ingested entries; the file never carries them. */
export function mergeFigmaKeyMetadataIntoEntries(
  entries: ProjectSourceStringEntry[],
  metadata: FigmaKeyMetadata | null,
): ProjectSourceStringEntry[] {
  if (!metadata || Object.keys(metadata.entries).length === 0) {
    return entries;
  }
  return entries.map((entry) => {
    const extra = metadata.entries[entry.key];
    if (!extra) {
      return entry;
    }
    return {
      ...entry,
      ...(extra.context && !entry.context?.trim() ? { context: extra.context } : {}),
      ...(extra.maxLength && !entry.maxLength ? { maxLength: extra.maxLength } : {}),
    };
  });
}
