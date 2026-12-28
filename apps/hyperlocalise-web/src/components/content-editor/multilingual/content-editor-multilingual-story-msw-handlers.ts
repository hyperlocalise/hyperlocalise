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

import type { ProjectFileContentEditorComment } from "@/api/routes/project/project.schema";
import { SAMPLE_IMAGE_TARGET } from "@/packages/content-editor/showing-files/media-samples.fixture";
import { contentEditorSegmentsFixture } from "@/components/content-editor/shared/content-editor.fixture";

/** French for the first strings, so the story's second language has some work done. */
const STORY_FRENCH: Record<string, string> = {
  "seg-01": "Avis en attente d’approbation",
  "seg-02": "Carte du tableau de bord indiquant combien d’avis doivent encore être approuvés.",
  "seg-03": "Votre avis est prêt pour approbation",
  "seg-04": "M’avertir lorsqu’un avis doit être approuvé",
  "seg-05": "Commencer la relecture des traductions",
  "seg-09": "Copier la source",
  "seg-11": "Modifications non enregistrées",
  "seg-12": "Enregistré à l’instant",
};

/** Translations saved from the story's Multilingual layout, by string and language. */
const savedStoryTranslations = new Map<string, string>();

export function saveStoryTranslation(segmentId: string, locale: string, text: string) {
  savedStoryTranslations.set(`${segmentId}:${locale}`, text);
}

function storyTranslation(segmentId: string, locale: string) {
  const saved = savedStoryTranslations.get(`${segmentId}:${locale}`);
  if (saved !== undefined) {
    return saved;
  }
  if (locale.startsWith("fr")) {
    return STORY_FRENCH[segmentId] ?? null;
  }
  const segment = contentEditorSegmentsFixture.find((item) => item.id === segmentId);
  return segment && segment.targetLocale === locale && segment.targetText
    ? segment.targetText
    : null;
}

type StoryComment = ProjectFileContentEditorComment;

/** Comments in the story's other languages, by string and language. */
const storyComments = new Map<string, StoryComment[]>([
  [
    "seg-02:fr-FR",
    [
      {
        externalCommentId: "story-fr-comment-1",
        type: "comment",
        status: null,
        text: "« avis » ou « relectures » ? Le reste du tableau de bord dit « relectures ».",
        createdAt: "2026-12-09T09:30:00.000Z",
        locale: "fr-FR",
        author: "Camille Martin",
        authorUserId: "user-camille",
      },
    ],
  ],
]);

export function addStoryComment(
  segmentId: string,
  locale: string,
  comment: Pick<StoryComment, "text" | "type"> & { parentCommentId?: string },
) {
  const key = `${segmentId}:${locale}`;
  const current = storyComments.get(key) ?? [];
  storyComments.set(key, [
    ...current,
    {
      externalCommentId: `story-${locale}-comment-${current.length + 1}`,
      type: comment.type,
      status: null,
      text: comment.text,
      createdAt: new Date().toISOString(),
      locale,
      author: "You",
      parentCommentId: comment.parentCommentId ?? null,
    },
  ]);
}

export function resolveStoryComment(segmentId: string, locale: string, commentId: string) {
  const key = `${segmentId}:${locale}`;
  storyComments.set(
    key,
    (storyComments.get(key) ?? []).map((comment) =>
      comment.externalCommentId === commentId
        ? { ...comment, resolvedAt: new Date().toISOString() }
        : comment,
    ),
  );
}

/** The hero image in three of the story's languages. The others have none yet. */
const STORY_IMAGE_STATUS: Record<string, "approved" | "needs_review" | "rejected"> = {
  vi: "needs_review",
  "fr-FR": "approved",
  "de-DE": "rejected",
};

export const contentEditorPictureLanguagesMswHandlers = [
  http.get(
    "*/api/orgs/:org/projects/:project/files/detail/cat/segments/:id/target",
    ({ request }) => {
      const locale = new URL(request.url).searchParams.get("targetLocale") ?? "";
      const status = STORY_IMAGE_STATUS[locale];
      return HttpResponse.json({
        target: status
          ? {
              text: SAMPLE_IMAGE_TARGET,
              externalTranslationId: null,
              isApproved: status === "approved",
              status,
              targetAssetUrl: SAMPLE_IMAGE_TARGET,
            }
          : null,
      });
    },
  ),
];

/** Answers the Multilingual layout's per-language reads with the story's strings. */
export const contentEditorMultilingualStoryMswHandlers = [
  http.get(
    "*/api/orgs/:org/projects/:project/files/detail/cat/segments/:id/comments",
    ({ request, params }) => {
      const locale = new URL(request.url).searchParams.get("targetLocale") ?? "";
      return HttpResponse.json({
        comments: storyComments.get(`${String(params.id)}:${locale}`) ?? [],
      });
    },
  ),
  http.get(
    "*/api/orgs/:org/projects/:project/files/detail/cat/segments/:id/target",
    ({ request, params }) => {
      const locale = new URL(request.url).searchParams.get("targetLocale") ?? "";
      const text = storyTranslation(String(params.id), locale);
      return HttpResponse.json({
        target:
          text === null
            ? null
            : {
                text,
                externalTranslationId: null,
                isApproved: false,
                status: "needs_review",
              },
      });
    },
  ),
];
