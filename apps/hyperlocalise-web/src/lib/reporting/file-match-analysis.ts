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
import { and, asc, eq, inArray } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { listAttachedProjectMemories } from "@/lib/memory/ensure-default-native-project-memory";
import { DEFAULT_PROJECT_BRANCH_NAME } from "@/lib/projects/branches/project-branch-name";

import { scoreSegments } from "./capture";
import { countSourceWords, MATCH_BUCKETS, matchBucket, type MatchBucket } from "./word-analysis";

export type FileMatchBand = { bucket: MatchBucket; segments: number; words: number };

/** How much of a file the project's memories already translate into one language. */
export type FileMatchAnalysis = {
  targetLocale: string;
  segments: number;
  words: number;
  /** Every band, best first. Their segments and words add up to the file's. */
  bands: FileMatchBand[];
  /** The memories looked in, in search order. */
  memories: { id: string; name: string; matchPenalty: number }[];
};

/**
 * Analyses a file the way Reports analyses a task on it (`analyseTaskLanguage`): the same strings,
 * scores, bands and word counts, with a repeated text counted as a repetition. It also looks at
 * each string's key and context, so it can tell in-context matches from exact ones. It records
 * nothing. Null when the project has no such file.
 *
 * Throws `MemoryMatchUnavailableError` when the memory could not be matched.
 */
export async function analyseFileMatches(input: {
  organizationId: string;
  projectId: string;
  sourcePath: string;
  sourceLocale: string;
  targetLocale: string;
  signal?: AbortSignal;
}): Promise<FileMatchAnalysis | null> {
  const { organizationId, projectId, sourceLocale, targetLocale } = input;
  const [file] = await db
    .select({ id: schema.repositorySourceFiles.id })
    .from(schema.repositorySourceFiles)
    .where(
      and(
        eq(schema.repositorySourceFiles.organizationId, organizationId),
        eq(schema.repositorySourceFiles.projectId, projectId),
        eq(schema.repositorySourceFiles.sourcePath, input.sourcePath),
        eq(schema.repositorySourceFiles.branchName, DEFAULT_PROJECT_BRANCH_NAME),
      ),
    );
  if (!file) return null;

  const keys = await db
    .select({
      id: schema.projectTranslationKeys.id,
      key: schema.projectTranslationKeys.key,
      context: schema.projectTranslationKeys.context,
      sourceText: schema.projectTranslationKeys.sourceText,
    })
    .from(schema.projectTranslationKeys)
    .where(
      and(
        eq(schema.projectTranslationKeys.organizationId, organizationId),
        eq(schema.projectTranslationKeys.projectId, projectId),
        eq(schema.projectTranslationKeys.repositorySourceFileId, file.id),
        eq(schema.projectTranslationKeys.isHidden, false),
      ),
    )
    .orderBy(asc(schema.projectTranslationKeys.position), asc(schema.projectTranslationKeys.id));

  const attached = await listAttachedProjectMemories(projectId);
  const names = attached.memoryIds.length
    ? await db
        .select({ id: schema.memories.id, name: schema.memories.name })
        .from(schema.memories)
        .where(inArray(schema.memories.id, attached.memoryIds))
    : [];
  const nameOf = new Map(names.map((memory) => [memory.id, memory.name]));

  const scoreOf = await scoreSegments(
    {
      ...attached,
      organizationId,
      projectId,
      sourceLocale,
      targetLocale,
      sourceEntries: Object.fromEntries(keys.map((key) => [key.id, key.sourceText])),
      segmentContexts: Object.fromEntries(
        keys.map((key) => [key.id, { segmentKey: key.key, context: key.context }]),
      ),
    },
    { signal: input.signal },
  );

  const bands = new Map<MatchBucket, FileMatchBand>(
    MATCH_BUCKETS.map((bucket) => [bucket, { bucket, segments: 0, words: 0 }]),
  );
  const seen = new Set<string>();
  let words = 0;
  for (const { id, sourceText } of keys) {
    const band = bands.get(matchBucket(scoreOf(id, sourceText), seen.has(sourceText)))!;
    seen.add(sourceText);
    const count = countSourceWords(sourceText, sourceLocale);
    band.segments += 1;
    band.words += count;
    words += count;
  }

  return {
    targetLocale,
    segments: keys.length,
    words,
    bands: [...bands.values()],
    memories: attached.memoryIds.map((id) => ({
      id,
      name: nameOf.get(id) ?? "",
      matchPenalty: attached.penalties[id] ?? 0,
    })),
  };
}
