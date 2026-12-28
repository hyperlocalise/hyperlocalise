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
import type {
  ProjectCaptureVideo,
  ProjectCaptureVideoSearch,
} from "@/packages/screenshots/describing-screenshots/capture";

/** A 4-second VP9 test pattern, so the stories play without a file or network. */
const CLIP_URL =
  "data:video/mp4;base64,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";

/** The first two cues say the same thing at different times. */
export function videoFixture(overrides: Partial<ProjectCaptureVideo> = {}): ProjectCaptureVideo {
  const cue = (index: number, startMs: number, sourceText: string, targetText: string | null) => ({
    key: `srt.000${index}`,
    translationKeyId: `key-${index}`,
    startMs,
    endMs: startMs + 1000,
    sourceText,
    targetText,
  });
  return {
    revisionId: "revision-1",
    captureId: "capture-1",
    revision: 1,
    title: "Product tour",
    screenId: "tour",
    branchName: "main",
    contentType: "video/mp4",
    durationMs: 4000,
    videoUrl: CLIP_URL,
    posterUrl: null,
    ranges: [
      {
        id: "range-1",
        translationKeyId: "key-cta",
        key: "signup.cta",
        sourcePath: "en.json",
        sourceText: "Create account",
        startMs: 1500,
        endMs: 3000,
      },
    ],
    captions: {
      sourcePath: "tour.srt",
      status: "ready",
      cues: [
        cue(1, 0, "Tap Continue", "Appuyez sur Continuer"),
        cue(2, 2000, "Tap Continue", null),
        cue(3, 3000, "Done", "Terminé"),
      ],
    },
    captionFiles: ["tour.srt", "tour-short.vtt"],
    ...overrides,
  };
}

/** Three suggestions: two clear matches and one text that two strings share. */
export function videoSuggestionsFixture(
  overrides: Partial<ProjectCaptureVideoSearch> = {},
): ProjectCaptureVideoSearch {
  const string = (key: string, sourceText: string, confidence: number) => ({
    translationKeyId: `key-${key}`,
    key,
    sourcePath: "en.json",
    sourceText,
    confidence,
  });
  return {
    available: true,
    scan: {
      id: "scan-1",
      status: "completed",
      error: null,
      checkedStringsCount: 240,
      createdAt: "2026-12-24T00:00:00Z",
      completedAt: "2026-12-24T00:00:20Z",
    },
    suggestions: [
      {
        id: "suggestion-1",
        startMs: 0,
        endMs: 1500,
        candidates: [string("welcome.title", "Welcome to Acme", 1)],
      },
      {
        id: "suggestion-2",
        startMs: 500,
        endMs: 2000,
        candidates: [
          string("welcome.continue", "Continue", 1),
          string("checkout.continue", "Continue", 1),
        ],
      },
      {
        id: "suggestion-3",
        startMs: 2000,
        endMs: 4000,
        candidates: [string("signup.terms", "By signing up you agree to our terms", 0.96)],
      },
    ],
    ...overrides,
  };
}
