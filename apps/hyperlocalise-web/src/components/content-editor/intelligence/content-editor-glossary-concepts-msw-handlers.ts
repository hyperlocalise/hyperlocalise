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

import type { ContentEditorGlossaryConcept } from "@/packages/strings/describing-strings/string-types";

export const STORY_TEAM_ID = "team-product";
export const STORY_TEAM_GLOSSARY = {
  id: "glossary-team-product",
  name: "Product team terms",
  teamId: STORY_TEAM_ID,
};

type StoryConceptBody = {
  primaryTerm: string;
  definition?: string;
  translatable?: boolean;
  terms: { locale: string; term: string }[];
};

/** Concepts added in this story session; the story's glossary lookup returns them. */
const addedConcepts: (ContentEditorGlossaryConcept & { sourceLocale: string })[] = [];

/** Concepts added so far whose source term appears in `sourceText`. */
export function readStoryAddedGlossaryConcepts(sourceText: string) {
  const text = sourceText.toLocaleLowerCase();
  return addedConcepts.filter((concept) => text.includes(concept.primaryTerm.toLocaleLowerCase()));
}

/** Saves a concept to the story's team glossary, as the glossary API does. */
export const contentEditorGlossaryConceptsMswHandlers = [
  http.post("*/v1/orgs/:organizationSlug/glossaries/:glossaryId/concepts", async ({ request }) => {
    const body = (await request.json()) as StoryConceptBody;
    const [source, ...targets] = body.terms;
    const id = `story-concept-${addedConcepts.length + 1}`;
    const concept = {
      id,
      glossaryId: STORY_TEAM_GLOSSARY.id,
      glossaryName: STORY_TEAM_GLOSSARY.name,
      glossaryUrl: "#",
      conceptUrl: "#",
      primaryTerm: body.primaryTerm,
      definition: body.definition ?? null,
      translatable: body.translatable ?? true,
      sourceLocale: source?.locale ?? "en-US",
      sourceTerms: source
        ? [{ id: `${id}-source`, locale: source.locale, text: source.term, preferred: true }]
        : [],
      targetTerms: targets.map((term, index) => ({
        id: `${id}-target-${index}`,
        locale: term.locale,
        text: term.term,
        preferred: true,
      })),
    };
    addedConcepts.push(concept);
    return HttpResponse.json({ concept: { id } }, { status: 201 });
  }),
];
