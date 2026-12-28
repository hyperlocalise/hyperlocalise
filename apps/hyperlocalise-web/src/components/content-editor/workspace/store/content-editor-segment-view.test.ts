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
import { describe, expect, it } from "vite-plus/test";

import type {
  ContentEditorFileContext,
  ContentEditorSegmentComment,
} from "@/packages/strings/describing-strings/string-types";

import { ContentEditorSegmentDraft } from "./content-editor-segment-draft";
import {
  composeLazySegmentView,
  composeSegmentView,
  toQueueSegment,
} from "./content-editor-segment-view";

const fileContext: ContentEditorFileContext = {
  sourcePath: "locales/en.json",
  filename: "en.json",
  sourceLocale: "en-GB",
  targetLocale: "fr-CA",
  providerKind: "crowdin",
  canEditTranslations: true,
  canAddComments: true,
};

describe("toQueueSegment", () => {
  it("strips editor fields from a full segment", () => {
    expect(
      toQueueSegment({
        id: "seg-01",
        index: 1,
        key: "hero.title",
        sourceText: "Hello",
      }),
    ).toEqual({
      id: "seg-01",
      index: 1,
      key: "hero.title",
      sourceText: "Hello",
    });
  });

  it("preserves sourcePath when present", () => {
    expect(
      toQueueSegment({
        id: "seg-01",
        index: 1,
        key: "hero.title",
        sourceText: "Hello",
        sourcePath: "locales/en.json",
      }),
    ).toEqual({
      id: "seg-01",
      index: 1,
      key: "hero.title",
      sourceText: "Hello",
      sourcePath: "locales/en.json",
    });
  });

  it("preserves hidden source-string state", () => {
    expect(
      toQueueSegment({
        id: "seg-01",
        index: 1,
        key: "hero.title",
        sourceText: "Hello",
        isHidden: true,
      }),
    ).toEqual({
      id: "seg-01",
      index: 1,
      key: "hero.title",
      sourceText: "Hello",
      isHidden: true,
    });
  });

  it("preserves locked segment state", () => {
    expect(
      toQueueSegment({
        id: "seg-01",
        index: 1,
        key: "hero.title",
        sourceText: "Hello",
        isLocked: true,
      }),
    ).toEqual({
      id: "seg-01",
      index: 1,
      key: "hero.title",
      sourceText: "Hello",
      isLocked: true,
    });
  });
});

describe("composeSegmentView", () => {
  it("uses file context locales and draft target/status", () => {
    const view = composeSegmentView({
      fileContext,
      meta: { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
      draft: new ContentEditorSegmentDraft("seg-01", "Bonjour", "needs_review"),
      comments: undefined,
      intelligence: undefined,
    });

    expect(view).toMatchObject({
      id: "seg-01",
      sourceLocale: "en-GB",
      targetLocale: "fr-CA",
      targetText: "Bonjour",
      status: "needs_review",
    });
  });

  it("hides leaked Office token names in the composed target", () => {
    const open = "\u001eHLOXPH_6F30_0\u001f";
    const close = "\u001eHLOXPH_6330_1\u001f";
    const view = composeSegmentView({
      fileContext,
      meta: {
        id: "seg-01",
        index: 1,
        key: "word/document.xml#0",
        sourceText: `${open}RECIPE${close} Strawberry Vanilla Pancakes`,
      },
      draft: new ContentEditorSegmentDraft(
        "seg-01",
        `${open}HLOXPH_6F30_0 レシピ${close} HLOXPH_6330_1 いちごとバニラのパンケーキ`,
        "reviewed",
      ),
      comments: undefined,
      intelligence: undefined,
    });

    expect(view.targetText).toBe(`${open}レシピ${close} いちごとバニラのパンケーキ`);
  });

  it("defaults to empty target and pending status without a draft", () => {
    const view = composeSegmentView({
      fileContext,
      meta: { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
      draft: undefined,
      comments: undefined,
      intelligence: undefined,
    });

    expect(view.targetText).toBe("");
    expect(view.status).toBe("pending");
  });

  it("maps intelligence fields onto the composed segment", () => {
    const view = composeSegmentView({
      fileContext,
      meta: { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
      draft: undefined,
      comments: undefined,
      intelligence: {
        glossaryTerms: [],
        productMeaning: "  Card description  ",
        maxLength: 80,
        segmentType: "card",
      },
    });

    expect(view.contextLabel).toBe("Card description");
    expect(view.maxLength).toBe(80);
    expect(view.tags).toEqual(["card"]);
  });

  it("checks a merged row against the strictest limit of its copies", () => {
    const meta = {
      id: "seg-01",
      index: 1,
      key: "hero.title",
      sourceText: "Hello",
      occurrenceCount: 2,
      otherCopiesMaxLength: 8,
    };
    const limits = (maxLength?: number) => {
      const intelligence = { glossaryTerms: [], ...(maxLength ? { maxLength } : {}) };
      return [
        composeSegmentView({
          fileContext,
          meta,
          draft: undefined,
          comments: undefined,
          intelligence,
        }).maxLength,
        composeLazySegmentView(meta, {
          fileContext: () => fileContext,
          draft: () => undefined,
          comments: () => undefined,
          openIssueCount: () => undefined,
          intelligence: () => intelligence,
        }).maxLength,
      ];
    };

    expect(limits(14)).toEqual([8, 8]);
    expect(limits(5)).toEqual([5, 5]);
    expect(limits()).toEqual([8, 8]);
  });

  it("ignores non-positive maxLength values", () => {
    const view = composeSegmentView({
      fileContext,
      meta: { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
      draft: undefined,
      comments: undefined,
      intelligence: {
        glossaryTerms: [],
        maxLength: 0,
      },
    });

    expect(view.maxLength).toBeUndefined();
  });

  it("adds comment and issue tags when comments are loaded", () => {
    const comments: ContentEditorSegmentComment[] = [
      { id: "c-1", type: "comment", status: null, text: "Note", createdAt: null, locale: null },
      {
        id: "i-1",
        type: "issue",
        status: "open",
        text: "Fix this",
        createdAt: null,
        locale: null,
      },
      {
        id: "i-2",
        type: "issue",
        status: "resolved",
        text: "Done",
        createdAt: null,
        locale: null,
      },
    ];

    const view = composeSegmentView({
      fileContext,
      meta: { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
      draft: undefined,
      comments,
      intelligence: { glossaryTerms: [], segmentType: "heading" },
    });

    expect(view.comments).toEqual(comments);
    expect(view.hasOpenIssues).toBe(true);
    expect(view.tags).toEqual(["heading", "3 comments", "1 issue"]);
  });

  it("uses sheet open-issue counts when comments have no issues", () => {
    const view = composeSegmentView({
      fileContext,
      meta: { id: "seg-01", index: 1, key: "hero.title", sourceText: "Hello" },
      draft: undefined,
      comments: [
        { id: "c-1", type: "comment", status: null, text: "Note", createdAt: null, locale: null },
      ],
      openIssueCount: 2,
      intelligence: { glossaryTerms: [], segmentType: "heading" },
    });

    expect(view.hasOpenIssues).toBe(true);
    expect(view.tags).toEqual(["heading", "1 comment", "2 issues"]);
  });
});
