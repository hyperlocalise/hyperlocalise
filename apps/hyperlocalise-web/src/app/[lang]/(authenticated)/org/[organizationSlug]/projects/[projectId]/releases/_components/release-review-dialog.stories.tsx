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
import { useState } from "react";
import { expect, screen, userEvent, within } from "storybook/test";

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

/** Every kind of change, with strings and languages that go away. */
const CHANGES = {
  ...DEMO,
  totals: { ...DEMO.totals, added: 1, updated: 1, removed: 2, lostApproval: 1 },
  locales: DEMO.locales.map((locale) =>
    locale.locale === "de-DE"
      ? { ...locale, publishedEntries: 0, removed: 1, empty: true, emptied: true }
      : { ...locale, added: 1, updated: 1, removed: 1 },
  ),
  changes: [
    {
      locale: "fr-FR",
      exportPath: "/checkout.json",
      key: "cart.gift",
      keyId: "key_10",
      change: "added",
      before: null,
      after: "Offrir ce panier",
      removalReason: null,
      exclusionReason: null,
    },
    {
      locale: "fr-FR",
      exportPath: "/checkout.json",
      key: "cart.checkout",
      keyId: "key_3",
      change: "updated",
      before: "Payer",
      after: "Passer la commande",
      removalReason: null,
      exclusionReason: null,
    },
    {
      locale: "de-DE",
      exportPath: "/checkout.json",
      key: "cart.total",
      keyId: "key_5",
      change: "removed",
      before: "Gesamtsumme",
      after: null,
      removalReason: "lost_approval",
      exclusionReason: "source_outdated",
    },
  ],
} as unknown as ReleaseReview;

const handlers = (body: ReleaseReview) => [
  http.get("*/api/orgs/acme/projects/project_1/ota-distributions/dist_1/review", () =>
    HttpResponse.json({ review: body }),
  ),
];

const meta = {
  title: "App/Releases/Review",
  component: ReleaseReviewDialog,
  render: function Render(args) {
    const [filters, setFilters] = useState(args.filters);
    return <ReleaseReviewDialog {...args} filters={filters} onFiltersChange={setFilters} />;
  },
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

/** The filters carry the counts. A language that would end up empty has to be confirmed. */
export const Changes: Story = {
  args: { filters: EMPTY_REVIEW_FILTERS },
  parameters: { msw: { handlers: handlers(CHANGES) } },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    const publish = await dialog.findByRole("button", { name: "Publish 1,284 strings" });
    await expect(publish).toBeDisabled();
    await userEvent.click(await dialog.findByRole("checkbox", { name: "Release them empty" }));
    await expect(publish).toBeEnabled();
    await userEvent.click(dialog.getByRole("button", { name: "Removed 2" }));
    await expect(dialog.getByText("Gesamtsumme")).toBeInTheDocument();
    await expect(dialog.queryByText("Passer la commande")).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "All changes" }));
  },
};

/** Enter in the search field must not publish. */
export const Search: Story = {
  args: { filters: EMPTY_REVIEW_FILTERS },
  parameters: { msw: { handlers: handlers({ ...CHANGES, locales: DEMO.locales }) } },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    const search = await dialog.findByRole("searchbox", { name: "Search keys and text" });
    await userEvent.type(search, "commande{Enter}");
    await expect(dialog.getByText("Passer la commande")).toBeInTheDocument();
    await expect(dialog.queryByText("Offrir ce panier")).not.toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Publish 1,284 strings" })).toBeEnabled();
  },
};

export const NotPublished: Story = {
  args: { filters: EMPTY_REVIEW_FILTERS },
  parameters: {
    msw: {
      handlers: [
        ...handlers({ ...CHANGES, locales: DEMO.locales }),
        http.post("*/ota-distributions/dist_1/release", () =>
          HttpResponse.json(
            { error: "publish_failed", message: "The bucket acme-eu refused the upload." },
            { status: 503 },
          ),
        ),
        http.get("*/ota-distributions/dist_1/live-release", () =>
          HttpResponse.json({
            liveRelease: { sequence: 23, releasedAt: "2026-12-12T09:30:00.000Z" },
          }),
        ),
      ],
    },
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.click(await dialog.findByRole("button", { name: "Publish 1,284 strings" }));
    await expect(await dialog.findByText("Nothing was published")).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Try publishing again" })).toBeEnabled();
  },
};
