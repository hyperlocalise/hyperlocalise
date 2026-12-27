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
import { http, HttpResponse } from "msw";

import type { ProjectFileContentEditorTranslation } from "@/api/routes/project/project.schema";
import {
  howTranslated,
  MISSED_TERM,
} from "@/packages/content-editor/explaining-translations/how-translated.fixture";
import type { TranslationFacts } from "@/packages/content-editor/explaining-translations/translation-facts";

const CAT_PATH = "*/v1/orgs/:organizationSlug/projects/:projectId/files/detail/cat";

/** How the first strings of the story's file were translated, by their place in the list. */
const FACTS: Record<number, TranslationFacts> = {
  1: howTranslated({ origin: "human", model: null }),
  2: MISSED_TERM,
  5: howTranslated({ projectContext: "A tool where teams review and approve translations." }),
  6: howTranslated({ projectContext: "A tool where teams review and approve translations." }),
  7: howTranslated({ origin: "memory", model: null, memoryMatchPercent: 100 }),
  9: howTranslated({
    origin: "machine_post_edited",
    originalText: "Chép nguồn",
    edit: { name: "Linh Tran", at: "2026-12-27T09:02:00Z" },
  }),
  10: howTranslated({ checks: ["text_only"] }),
  12: howTranslated({ checks: ["text_only"] }),
  13: howTranslated({ checks: ["low_quality"] }),
};

const MATCH_PERCENTS: Record<number, number> = {
  1: 100,
  2: 92,
  3: 86,
  4: 100,
  6: 78,
  7: 100,
  9: 100,
  11: 100,
  13: 88,
  14: 91,
};

/** `seg-07` and the like are numbered from 1. */
const place = (segmentId: string) => Number(segmentId.match(/\d+$/)?.[0]);

/** What the server says about who wrote a story string's saved translation. */
export function storyTranslationOrigin(
  segmentId: string,
): Pick<ProjectFileContentEditorTranslation, "origin" | "version"> {
  return { origin: FACTS[place(segmentId)]?.origin ?? "human", version: 1 };
}

type SegmentsBody = { segments: { externalStringId: string }[] };

export const contentEditorHowTranslatedMswHandlers = [
  http.post(`${CAT_PATH}/how-translated`, async ({ request }) => {
    const { segments } = (await request.json()) as SegmentsBody;
    return HttpResponse.json({
      strings: segments.flatMap(({ externalStringId }) => {
        const facts = FACTS[place(externalStringId)];
        return facts ? [{ externalStringId, origin: facts.origin, checks: facts.checks }] : [];
      }),
    });
  }),
  http.get(`${CAT_PATH}/segments/:segmentId/how-translated`, ({ params }) =>
    HttpResponse.json({ howTranslated: FACTS[place(String(params.segmentId))] ?? null }),
  ),
  http.post(`${CAT_PATH}/tm-best-matches`, async ({ request }) => {
    const { segments } = (await request.json()) as SegmentsBody;
    return HttpResponse.json({
      matches: segments.flatMap(({ externalStringId }) => {
        const matchPercent = MATCH_PERCENTS[place(externalStringId)];
        return matchPercent ? [{ externalStringId, matchPercent }] : [];
      }),
    });
  }),
];
