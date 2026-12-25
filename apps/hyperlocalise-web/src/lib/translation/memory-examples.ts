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
import { createGoSvcServerClient } from "@/lib/go-svc/go-svc-server-client";

/** An approved translation of a similar string, as `hl run --examples` reads it. */
export type MemoryExample = { source: string; target: string };

/** go-svc takes at most this many texts in one request. */
const TEXTS_PER_REQUEST = 200;
const PARALLEL_REQUESTS = 4;
/** Examples only help, so a job waits this long for them at most and goes on with what it has. */
const EXAMPLES_BUDGET_MS = 3 * 60_000;

/**
 * Up to three approved translations similar to each string, by locale and key, from the project's
 * memories. Never throws: a search that fails or runs out of time leaves its strings without
 * examples, and `complete` is then false.
 */
export async function findMemoryExamples(input: {
  organizationId: string;
  projectId: string;
  sourceLocale: string;
  /** The strings the model will translate: locale -> key -> source text. */
  entriesByLocale: Record<string, Record<string, string>>;
}): Promise<{ examples: Record<string, Record<string, MemoryExample[]>>; complete: boolean }> {
  const signal = AbortSignal.timeout(EXAMPLES_BUDGET_MS);
  const requests = Object.entries(input.entriesByLocale).flatMap(([targetLocale, entries]) => {
    const texts = [...new Set(Object.values(entries).filter((text) => text.trim()))];
    return Array.from({ length: Math.ceil(texts.length / TEXTS_PER_REQUEST) }, (_, index) => ({
      targetLocale,
      texts: texts.slice(index * TEXTS_PER_REQUEST, (index + 1) * TEXTS_PER_REQUEST),
    }));
  });
  const found = new Map<string, Map<string, MemoryExample[]>>();
  let complete = true;
  const queue = requests.values();
  const work = async () => {
    for (const { targetLocale, texts } of queue) {
      try {
        const { examples } = await createGoSvcServerClient().memory.examples(
          {
            organizationId: input.organizationId,
            projectId: input.projectId,
            sourceLocale: input.sourceLocale,
            targetLocale,
            texts,
          },
          { signal },
        );
        const byText = found.get(targetLocale) ?? new Map<string, MemoryExample[]>();
        found.set(targetLocale, byText);
        texts.forEach((text, index) => {
          if (examples[index]?.length) byText.set(text, examples[index]);
        });
      } catch {
        complete = false;
        // The next request would most likely fail as well.
        return;
      }
    }
  };
  await Promise.all(Array.from({ length: PARALLEL_REQUESTS }, work));

  const examples: Record<string, Record<string, MemoryExample[]>> = {};
  for (const [locale, byText] of found) {
    const entries = Object.entries(input.entriesByLocale[locale] ?? {}).flatMap(([key, text]) => {
      const list = byText.get(text);
      return list ? [[key, list] as const] : [];
    });
    if (entries.length > 0) examples[locale] = Object.fromEntries(entries);
  }
  return { examples, complete };
}
