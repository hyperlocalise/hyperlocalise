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
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { http, HttpResponse } from "msw";

import { ReleaseReviewDialog } from "./release-review-dialog";
import {
  EMPTY_REVIEW_FILTERS,
  type ReleaseReview,
  type ReleaseReviewExclusion,
} from "./release-review-model";

function exclusion(
  index: number,
  key: string,
  locale: string,
  reason: ReleaseReviewExclusion["reason"],
  exportPath = "/checkout.json",
): ReleaseReviewExclusion {
  return { locale, exportPath, key, keyId: `key_${index}`, reason };
}

function review(
  exclusions: ReleaseReviewExclusion[],
  locales: string[],
  excludedNeverPublished: number,
): ReleaseReview {
  return {
    previewId: "preview_1",
    baseline: { sequence: 23, releasedAt: "2026-12-12T09:30:00.000Z", format: "json" },
    format: "json",
    totals: {
      publishedEntries: 1284,
      publishedFiles: 2,
      added: 0,
      updated: 0,
      removed: 0,
      lostApproval: 0,
      excludedNeverPublished,
    },
    files: [
      {
        exportPath: "/checkout.json",
        sourcePath: "checkout.json",
        fileId: "file_1",
        added: 0,
        updated: 0,
        removed: 0,
      },
    ],
    locales: locales.map((locale) => ({
      locale,
      isSource: false,
      publishedEntries: 640,
      added: 0,
      updated: 0,
      removed: 0,
      empty: false,
      emptied: false,
      removedFromRelease: false,
      excluded: { untranslated: 1, not_approved: 1, waiting_for_reviews: 2, source_outdated: 1 },
    })),
    changes: [],
    changesTruncated: false,
    exclusions,
    exclusionsTruncated: excludedNeverPublished > exclusions.length,
    blockers: [],
    experiments: [],
  } as unknown as ReleaseReview;
}

const DEMO = review(
  [
    exclusion(1, "cart.title", "fr-FR", "waiting_for_reviews"),
    exclusion(2, "cart.empty", "fr-FR", "waiting_for_reviews"),
    exclusion(3, "cart.checkout", "fr-FR", "not_approved"),
    exclusion(4, "cart.coupon", "de-DE", "untranslated"),
    exclusion(5, "cart.total", "de-DE", "source_outdated"),
  ],
  ["fr-FR", "de-DE"],
  5,
);

const REASONS = ["waiting_for_reviews", "not_approved", "untranslated", "source_outdated"] as const;

const WORST = review(
  [
    exclusion(
      1,
      "patientPortal.medicationReminders.notificationPreferences.emailDigestFrequencyDescription",
      "zh-Hant-HK",
      "waiting_for_reviews",
    ),
    exclusion(2, "a", "sr-Latn-RS", "source_outdated"),
    exclusion(
      3,
      "Are you sure you want to delete this? This can't be undone.",
      "ar-SA",
      "not_approved",
    ),
    exclusion(4, "카트.제목", "ko-KR", "untranslated"),
    ...Array.from({ length: 196 }, (_, index) =>
      exclusion(index + 5, `cart.item_${index}`, "fr-FR", REASONS[index % 4]!),
    ),
  ],
  ["zh-Hant-HK", "sr-Latn-RS", "ar-SA", "ko-KR", "fr-FR"],
  12_840,
);

const handlers = (body: ReleaseReview) => [
  http.get("*/api/orgs/acme/projects/project_1/ota-distributions/dist_1/review", () =>
    HttpResponse.json({ review: body }),
  ),
];

const meta = {
  title: "App/Releases/Review",
  component: ReleaseReviewDialog,
  parameters: { layout: "fullscreen", msw: { handlers: handlers(DEMO) } },
  args: {
    organizationSlug: "acme",
    projectId: "project_1",
    distribution: { id: "dist_1", name: "Mobile app", branchName: "main", destinationName: null },
    filters: { ...EMPTY_REVIEW_FILTERS, change: "excluded" },
    canPublish: true,
    onFiltersChange: () => undefined,
    onClose: () => undefined,
    onPublished: async () => undefined,
    fallbackErrorMessage: "Could not release.",
  },
} satisfies Meta<typeof ReleaseReviewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One string held back for each reason. */
export const HeldBack: Story = {};

export const HeldBackWorstCase: Story = { parameters: { msw: { handlers: handlers(WORST) } } };
