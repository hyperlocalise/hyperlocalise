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
  ProjectCapture,
  ProjectCaptureNode,
  ProjectCaptureVideoSuggestionsResponse,
} from "@/lib/visual-context/project-captures.types";

import type { ProjectCaptureUploadRow } from "./project-captures-section-view";

function placeholderImage(label: string, color: string) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="${color}"/><text x="640" y="360" font-family="sans-serif" font-size="56" text-anchor="middle" fill="#fff">${label}</text></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function capture(
  overrides: Partial<ProjectCapture> & { id: string },
  latest: Partial<NonNullable<ProjectCapture["latest"]>> | null = {},
): ProjectCapture {
  return {
    source: "storybook",
    sourceInstance: "https://storybook.example.com",
    screenId: "checkout-button--primary",
    locale: "en-US",
    viewport: { width: 1280, height: 720 },
    variant: "default",
    title: "Checkout / Button",
    branchName: null,
    inherited: false,
    createdAt: "2026-12-17T03:00:00Z",
    updatedAt: "2026-12-18T03:00:00Z",
    failure: null,
    latest:
      latest === null
        ? null
        : {
            id: `${overrides.id}-r3`,
            revision: 3,
            mediaType: "html",
            capturedAt: "2026-12-18T02:55:00Z",
            uploadedAt: "2026-12-18T03:00:00Z",
            digest: null,
            mappedKeyCount: 4,
            occurrenceCount: 5,
            nodeCount: 5,
            unresolvedCount: 0,
            durationMs: null,
            thumbnailUrl: placeholderImage("Checkout", "#2563eb"),
            ...latest,
          },
    ...overrides,
  };
}

export const projectCapturesFixture: ProjectCapture[] = [
  capture({ id: "desktop" }),
  capture(
    { id: "mobile", viewport: { width: 375, height: 812 } },
    { unresolvedCount: 2, thumbnailUrl: placeholderImage("Mobile", "#1d4ed8") },
  ),
  capture({ id: "dark", variant: "dark" }, { thumbnailUrl: placeholderImage("Dark", "#0f172a") }),
  capture(
    {
      id: "pricing",
      screenId: "pricing-page--default",
      title: "Pricing page",
      failure: {
        revisionId: "pricing-r4",
        revision: 4,
        attemptedAt: "2026-12-18T04:00:00Z",
        problems: [
          {
            code: "resource_missing",
            path: "index.html",
            message: '"hero.png" is not in the bundle',
          },
          { code: "active_content_removed", path: "index.html", message: "a script was removed" },
          { code: "path_invalid", path: "../x.css", message: "path leaves the bundle" },
          { code: "file_type_unsupported", path: "logo.svg", message: "SVG files are not allowed" },
        ],
      },
    },
    { thumbnailUrl: placeholderImage("Pricing", "#059669"), mappedKeyCount: 12 },
  ),
  capture(
    {
      id: "manual",
      source: "upload",
      sourceInstance: "manual",
      screenId: "onboarding",
      title: null,
      inherited: true,
    },
    { thumbnailUrl: null, capturedAt: null, mappedKeyCount: 2 },
  ),
];

export const projectCaptureUploadsFixture: ProjectCaptureUploadRow[] = [
  { id: "u1", name: "button--primary.375x812.hlpreview.zip", status: "done", unresolvedCount: 1 },
  { id: "u2", name: "pricing.hlpreview.zip", status: "uploading" },
  {
    id: "u3",
    name: "broken.hlpreview.zip",
    status: "failed",
    error: "errorInvalid",
    problems: [
      { code: "resource_missing", path: "index.html", message: '"a.png" is not in the bundle' },
    ],
  },
];

export const projectCaptureNodesFixture: ProjectCaptureNode[] = [
  {
    nodeId: "save",
    key: "actions.save",
    sourcePath: null,
    status: "ambiguous",
    binding: null,
    candidates: [
      {
        translationKeyId: "k1",
        key: "actions.save",
        sourcePath: "locales/web.json",
        sourceText: "Save",
      },
      {
        translationKeyId: "k2",
        key: "actions.save",
        sourcePath: "locales/app.json",
        sourceText: "Save changes",
      },
    ],
  },
  {
    nodeId: "promo",
    key: "promo.banner",
    sourcePath: null,
    status: "not_found",
    binding: null,
    candidates: [],
  },
  {
    nodeId: "cta",
    key: "checkout.pay",
    sourcePath: null,
    status: "bound",
    binding: {
      translationKeyId: "k3",
      key: "checkout.pay",
      sourcePath: "locales/web.json",
      sourceText: "Pay now",
    },
    candidates: [],
  },
];

/** Three suggestions: two clear matches and one text that two strings share. */
export function videoSuggestionsFixture(
  overrides: Partial<ProjectCaptureVideoSuggestionsResponse> = {},
): ProjectCaptureVideoSuggestionsResponse {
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
