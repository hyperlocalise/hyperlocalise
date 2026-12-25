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
import { useState } from "react";
import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, screen, userEvent, within } from "storybook/test";

import { loaded, notLoaded } from "@/packages/releases/browsing-distributions/release-load.fixture";

import {
  EMPTY_REVIEW_FILTERS,
  type ReleaseReceipt,
  type ReleaseReview,
  type ReleaseReviewExclusion,
} from "./release-review";
import { ReleaseReviewDialog } from "./release-review-dialog";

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
    baseline: {
      releaseId: "release_23",
      sequence: 23,
      releasedAt: "2026-12-12T09:30:00.000Z",
      format: "json",
    },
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
  };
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
const CHANGES: ReleaseReview = {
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
};

const receipt: ReleaseReceipt = {
  releaseId: "release_24",
  sequence: 24,
  releasedAt: "2026-12-20T09:30:00.000Z",
  timestamp: 1_797_759_000,
  previewId: "preview_1",
  destination: { kind: "hosted" },
  publicHash: "9f2c4b7a1e5d48c6b3a0f7e2d1c94b86",
  manifestUrl: "https://ota.example/9f2c4b7a1e5d48c6b3a0f7e2d1c94b86/manifest.json",
  exampleContentUrl: "https://ota.example/9f2c4b7a1e5d48c6b3a0f7e2d1c94b86/fr-FR/checkout.json",
};

const meta = {
  title: "Packages/Releases/Reviewing releases/Review dialog",
  component: ReleaseReviewDialog,
  render: function Render(args) {
    const [filters, setFilters] = useState(args.filters);
    const [acknowledged, setAcknowledged] = useState(args.acknowledged);
    return (
      <ReleaseReviewDialog
        {...args}
        filters={filters}
        onFiltersChange={setFilters}
        acknowledged={acknowledged}
        onAcknowledgedChange={setAcknowledged}
      />
    );
  },
  parameters: { layout: "fullscreen" },
  args: {
    distribution: { name: "Mobile app", destinationName: null },
    review: loaded(DEMO),
    phase: { kind: "idle" },
    acknowledged: false,
    filters: { ...EMPTY_REVIEW_FILTERS, change: "excluded" },
    canPublish: true,
    renderEditorLink: ({ keyId }) => <a href={`#${keyId}`} />,
    onAcknowledgedChange: fn(),
    onFiltersChange: fn(),
    onPublish: fn(),
    onCheckStatus: fn(),
    onClose: fn(),
  },
} satisfies Meta<typeof ReleaseReviewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

/** One string held back for each reason. */
export const HeldBack: Story = {};

export const HeldBackWorstCase: Story = { args: { review: loaded(WORST) } };

/** The filters carry the counts. A language that would end up empty has to be confirmed. */
export const Changes: Story = {
  args: { filters: EMPTY_REVIEW_FILTERS, review: loaded(CHANGES) },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    const publish = await dialog.findByRole("button", { name: "Publish 1,284 strings" });
    await expect(publish).toBeDisabled();
    await userEvent.click(await dialog.findByRole("checkbox", { name: "Release them empty" }));
    await expect(publish).toBeEnabled();
    await userEvent.click(dialog.getByRole("button", { name: "Removed 2" }));
    await expect(dialog.getByText("Gesamtsumme")).toBeInTheDocument();
    await expect(dialog.queryByText("Passer la commande")).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole("button", { name: "All changes" }));
    await userEvent.click(publish);
    await expect(args.onPublish).toHaveBeenCalledWith(CHANGES);
  },
};

const NOTHING_EMPTIED = loaded({ ...CHANGES, locales: DEMO.locales });

/** Enter in the search field must not publish. */
export const Search: Story = {
  args: { filters: EMPTY_REVIEW_FILTERS, review: NOTHING_EMPTIED },
  play: async ({ args }) => {
    const dialog = within(await screen.findByRole("dialog"));
    const search = await dialog.findByRole("searchbox", { name: "Search keys and text" });
    await userEvent.type(search, "commande{Enter}");
    await expect(dialog.getByText("Passer la commande")).toBeInTheDocument();
    await expect(dialog.queryByText("Offrir ce panier")).not.toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Publish 1,284 strings" })).toBeEnabled();
    await expect(args.onPublish).not.toHaveBeenCalled();
  },
};

export const NotPublished: Story = {
  args: {
    filters: EMPTY_REVIEW_FILTERS,
    review: NOTHING_EMPTIED,
    phase: {
      kind: "failed",
      message: "The bucket acme-eu refused the upload.",
      liveRelease: { ...receipt, sequence: 23 },
    },
  },
  play: async () => {
    const dialog = within(await screen.findByRole("dialog"));
    await expect(await dialog.findByText("Nothing was published")).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Try publishing again" })).toBeEnabled();
  },
};

/** No answer came back, so nobody can publish again before the live release is known. */
export const NotConfirmed: Story = {
  args: {
    filters: EMPTY_REVIEW_FILTERS,
    review: NOTHING_EMPTIED,
    phase: { kind: "unconfirmed", previewId: "preview_1" },
  },
};

export const Published: Story = {
  args: {
    review: NOTHING_EMPTIED,
    phase: { kind: "published", receipt, cachePurge: "purged", alreadyPublished: false },
  },
};

export const NotCompared: Story = {
  args: { review: notLoaded("The release files could not be read.") },
};
