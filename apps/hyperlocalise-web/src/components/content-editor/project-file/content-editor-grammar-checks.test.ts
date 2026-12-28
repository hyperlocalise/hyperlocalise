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
import { beforeEach, describe, expect, it, vi } from "vite-plus/test";

import type { GrammarMistake } from "@/lib/qa/grammar-mistake";
import { DEFAULT_QA_POLICY, type QaCheckPolicy } from "@/packages/qa/setting-checks/qa-policy";
import type { ContentEditorSegment } from "@/packages/strings/describing-strings/string-types";

const post = vi.hoisted(() => vi.fn());
vi.mock("@/lib/api-client-instance", () => ({
  apiClient: {
    api: {
      orgs: {
        ":organizationSlug": {
          projects: {
            ":projectId": { files: { detail: { cat: { grammar: { $post: post } } } } },
          },
        },
      },
    },
  },
}));

import { fetchEditorGrammarChecks, grammarFormatChecks } from "./content-editor-grammar-checks";

const segment = {
  id: "key-1",
  key: "opinion",
  sourceText: "Your opinion",
  targetLocale: "ja-JP",
} as ContentEditorSegment;
const value = "お客様の以見わ";
const wrongKanji: GrammarMistake = {
  kind: "spelling",
  text: "以見",
  spanStart: 4,
  spanEnd: 6,
  suggestion: "意見",
  explanation: "Wrong kanji.",
};
const wrongParticle: GrammarMistake = {
  text: "見わ",
  spanStart: 5,
  spanEnd: 7,
  suggestion: "見は",
  explanation: "Wrong particle.",
};
const policy: QaCheckPolicy = {
  ...DEFAULT_QA_POLICY,
  grammar: { enabled: true, severity: "warning" },
  spelling: { enabled: true, severity: "error", ai: true },
};

const input = () => ({
  organizationSlug: "acme",
  projectId: "project-1",
  segment,
  value,
  policy,
  acceptsWord: () => false,
  limitMessage: "No credit",
  cache: new Map(),
});
const answer = (status: number, body: unknown = {}) =>
  post.mockResolvedValue({ status, json: async () => body });

beforeEach(() => post.mockReset());

describe("grammarFormatChecks", () => {
  const rows = (overrides: Partial<Parameters<typeof grammarFormatChecks>[0]> = {}) =>
    grammarFormatChecks({
      mistakes: [wrongKanji, wrongParticle],
      segment,
      value,
      policy,
      acceptsWord: () => false,
      ...overrides,
    });

  it("shows each mistake at the level of its own check", () => {
    expect(rows()).toEqual([
      {
        id: "spelling-ai:Wrong kanji. Suggestion: 意見",
        label: "Spelling",
        status: "fail",
        category: "spelling",
        message: "Wrong kanji. Suggestion: 意見",
        relatedTokens: ["以見", "意見"],
      },
      expect.objectContaining({
        label: "Grammar",
        status: "warn",
        relatedTokens: ["見わ", "見は"],
      }),
    ]);
  });

  it("leaves out grammar when only AI spelling is on", () => {
    const grammar = { enabled: false, severity: "warning" as const };
    expect(rows({ policy: { ...policy, grammar } }).map((row) => row.label)).toEqual(["Spelling"]);
  });

  it("leaves out spelling that is off, not read by AI, or that a dictionary accepts", () => {
    const { spelling } = policy;
    expect(rows({ policy: { ...policy, spelling: { ...spelling, enabled: false } } })).toHaveLength(
      1,
    );
    expect(rows({ policy: { ...policy, spelling: { ...spelling, ai: false } } })).toHaveLength(1);
    expect(rows({ acceptsWord: (word) => word === "以見" })).toHaveLength(1);
  });
});

describe("fetchEditorGrammarChecks", () => {
  it("asks once for a text", async () => {
    answer(200, { mistakes: [wrongParticle] });
    const request = input();
    expect(await fetchEditorGrammarChecks(request)).toHaveLength(1);
    expect(await fetchEditorGrammarChecks(request)).toHaveLength(1);
    expect(post).toHaveBeenCalledTimes(1);
    await fetchEditorGrammarChecks({ ...request, value: `${value}。` });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it("says when the AI credit ran out, and asks again later", async () => {
    answer(402);
    const request = input();
    expect(await fetchEditorGrammarChecks(request)).toEqual([
      expect.objectContaining({ id: "grammar-limit", status: "warn", message: "No credit" }),
    ]);
    answer(200, { mistakes: [] });
    expect(await fetchEditorGrammarChecks(request)).toEqual([]);
  });

  it("has no answer when the check fails", async () => {
    answer(503);
    expect(await fetchEditorGrammarChecks(input())).toBeNull();
  });
});
