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
import type { ProjectCapture } from "@/packages/screenshots/describing-screenshots/capture";
import type {
  GalleryCapture,
  GalleryItem,
  GalleryQuery,
  GalleryString,
  GalleryUpload,
} from "@/packages/screenshots/describing-screenshots/gallery";
import type { ProjectScreenshot } from "@/packages/screenshots/describing-screenshots/screenshot";

import type { GalleryCoverage } from "./gallery-figures";
import { samplePictures } from "./sample-pictures.fixture";

const ADA = { id: "user-1", name: "Ada Lovelace" };
const KENJI = { id: "user-2", name: "Kenji Mori" };

function screenshot(
  overrides: Partial<ProjectScreenshot> & Pick<ProjectScreenshot, "id" | "imageUrl">,
): GalleryItem {
  return {
    type: "screenshot",
    kind: "image",
    screenshot: {
      name: null,
      filename: "screen.png",
      width: 1280,
      height: 800,
      source: "upload",
      figmaUrl: null,
      branchName: null,
      manualBindingsCount: 0,
      autoBindingsCount: 0,
      activeMatchProcess: null,
      createdBy: ADA,
      createdAt: "2026-12-29T18:30:00Z",
      updatedAt: "2026-12-29T18:30:00Z",
      ...overrides,
    },
  };
}

function capture(
  {
    id,
    uploadedAt = "2026-12-28T10:00:00Z",
    ...overrides
  }: Partial<ProjectCapture> & {
    id: string;
    uploadedAt?: string;
  },
  latest: Partial<NonNullable<ProjectCapture["latest"]>>,
): ProjectCapture {
  return {
    id,
    source: "storybook",
    sourceInstance: "https://storybook.example.com",
    screenId: id,
    locale: "en-US",
    viewport: { width: 1280, height: 800 },
    variant: "default",
    title: null,
    branchName: null,
    inherited: false,
    createdAt: uploadedAt,
    updatedAt: uploadedAt,
    createdBy: null,
    failure: null,
    latest: {
      id: `${id}-r3`,
      revision: 3,
      mediaType: "html",
      capturedAt: null,
      uploadedAt,
      digest: null,
      mappedKeyCount: 14,
      occurrenceCount: 16,
      nodeCount: 16,
      unresolvedCount: 0,
      thumbnailUrl: null,
      durationMs: null,
      ...latest,
    },
    ...overrides,
  };
}

function screen(captures: ProjectCapture[], counts: Partial<GalleryCapture> = {}): GalleryItem {
  const cover = captures[0]!;
  const unique = <T>(values: T[]) => [...new Set(values)];
  return {
    type: "capture",
    kind: cover.latest?.mediaType ?? "html",
    capture: {
      cover,
      captureCount: captures.length,
      viewports: unique(captures.map(({ viewport }) => JSON.stringify(viewport))).map(
        (viewport) => JSON.parse(viewport) as ProjectCapture["viewport"],
      ),
      variants: unique(captures.map(({ variant }) => variant)),
      locales: unique(captures.map(({ locale }) => locale)),
      stringsCount: cover.latest?.mappedKeyCount ?? 0,
      toReviewCount: 0,
      unresolvedCount: captures.reduce(
        (sum, { latest }) => sum + (latest?.unresolvedCount ?? 0),
        0,
      ),
      refusedCount: captures.filter(({ failure }) => failure).length,
      ...counts,
    },
  };
}

const checkoutPage = {
  screenId: "checkout-page--default",
  title: "Checkout / Page",
};

/** One page at two sizes, in two themes and two languages. */
export const checkoutCapturesFixture: ProjectCapture[] = [
  capture({ id: "checkout-page", ...checkoutPage }, { thumbnailUrl: samplePictures.checkout() }),
  capture(
    { id: "checkout-page-dark", ...checkoutPage, variant: "dark" },
    { thumbnailUrl: samplePictures.checkout(true) },
  ),
  capture(
    { id: "checkout-page-de", ...checkoutPage, locale: "de-DE" },
    { thumbnailUrl: samplePictures.checkout(false, true) },
  ),
  capture(
    { id: "checkout-page-phone", ...checkoutPage, viewport: { width: 375, height: 812 } },
    { thumbnailUrl: samplePictures.checkoutPhone(), unresolvedCount: 2 },
  ),
];

export const tourCaptureFixture = capture(
  {
    id: "product-tour",
    source: "upload",
    sourceInstance: "manual",
    title: "Product tour",
    viewport: { width: 1280, height: 720 },
    createdBy: ADA,
    uploadedAt: "2026-12-29T15:30:00Z",
  },
  {
    mediaType: "video",
    revision: 1,
    thumbnailUrl: samplePictures.tour(),
    mappedKeyCount: 38,
    durationMs: 84_000,
  },
);

const pricingCaptures = [
  capture(
    {
      id: "pricing-page",
      title: "Pricing page",
      uploadedAt: "2026-12-27T08:00:00Z",
      failure: {
        revisionId: "pricing-page-r4",
        revision: 4,
        attemptedAt: "2026-12-28T04:00:00Z",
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
    { thumbnailUrl: samplePictures.pricing(), mappedKeyCount: 12 },
  ),
];

const orderEmail = {
  title: "Order shipped email",
  screenId: "emails-order-shipped",
  source: "upload" as const,
  sourceInstance: "manual",
  viewport: { width: 700, height: 900 },
  createdBy: KENJI,
  uploadedAt: "2026-12-26T07:00:00Z",
};

/** Every kind, and everything an item can need. */
export const galleryItemsFixture: GalleryItem[] = [
  screenshot({
    id: "shot-checkout",
    name: "Checkout",
    filename: "checkout.png",
    imageUrl: samplePictures.checkout(),
    manualBindingsCount: 12,
    autoBindingsCount: 4,
  }),
  screen([tourCaptureFixture]),
  screen(checkoutCapturesFixture),
  screenshot({
    id: "shot-settings",
    name: "Account settings",
    filename: "settings.png",
    imageUrl: samplePictures.settings(),
    source: "figma",
    figmaUrl: "https://www.figma.com/design/example?node-id=1-2",
    manualBindingsCount: 3,
    createdBy: null,
    createdAt: "2026-12-28T09:00:00Z",
  }),
  screenshot({
    id: "shot-onboarding",
    name: "Onboarding step 1",
    filename: "onboarding-1.png",
    imageUrl: samplePictures.onboarding(),
    width: 375,
    height: 812,
    source: "api",
    branchName: "feature/onboarding",
    activeMatchProcess: { id: "process-1", status: "in_progress" },
    createdAt: "2026-12-27T09:00:00Z",
  }),
  screen(pricingCaptures),
  screen(
    [
      capture(
        {
          id: "winter-sale",
          source: "upload",
          sourceInstance: "manual",
          title: "Winter sale",
          viewport: { width: 720, height: 1280 },
          createdBy: KENJI,
          uploadedAt: "2026-12-26T08:00:00Z",
        },
        {
          mediaType: "video",
          revision: 2,
          thumbnailUrl: samplePictures.promo(),
          mappedKeyCount: 3,
          durationMs: 15_000,
        },
      ),
    ],
    { toReviewCount: 5 },
  ),
  screen([
    capture(
      { id: "order-email", ...orderEmail },
      { thumbnailUrl: samplePictures.email(), mappedKeyCount: 9 },
    ),
    capture(
      { id: "order-email-fr", ...orderEmail, locale: "fr-FR" },
      { thumbnailUrl: samplePictures.email(), mappedKeyCount: 9 },
    ),
    capture(
      { id: "order-email-ja", ...orderEmail, locale: "ja-JP" },
      { thumbnailUrl: samplePictures.email(), mappedKeyCount: 9 },
    ),
  ]),
  screenshot({
    id: "shot-home",
    name: "Home",
    filename: "home.png",
    imageUrl: samplePictures.home(),
    source: "figma",
    manualBindingsCount: 11,
    autoBindingsCount: 7,
    createdBy: null,
    createdAt: "2026-12-25T07:00:00Z",
  }),
  screenshot({
    id: "shot-empty",
    filename: "capture-2026-11-18.png",
    imageUrl: samplePictures.button(),
    height: 720,
    source: "capture",
    createdBy: null,
    createdAt: "2026-11-18T08:00:00Z",
  }),
];

export const galleryFactsFixture = {
  total: 74,
  libraryTotal: 74,
  counts: { all: 74, image: 48, html: 18, video: 8 },
  attention: { toReviewCount: 61, toReviewItems: 14, unresolvedCount: 2, refusedCount: 1 },
};

export const galleryCoverageFixture: GalleryCoverage = {
  totalStrings: 1284,
  coveredStrings: 874,
  percents: { covered: 68, pending: 4 },
  uncoveredStrings: 349,
  mostUncoveredFile: "locales/en/emails.json",
};

export const galleryFilesFixture = ["locales/en/app.json", "locales/en/checkout.json"];

export const galleryStringsFixture: GalleryString[] = [
  { id: "s1", key: "checkout.coupon.label", text: "Discount code", state: "review" },
  { id: "s2", key: "checkout.title", text: "Checkout", state: "linked" },
  { id: "s3", key: "checkout.email", text: "Email", state: "linked" },
  { id: "s4", key: "checkout.address", text: "Delivery address", state: "linked" },
  { id: "s5", key: "checkout.pay", text: "Pay now", state: "linked" },
];

export const galleryHtmlStringsFixture: GalleryString[] = [
  { id: "n1", key: "actions.save", text: "", state: "choose", candidateCount: 2 },
  { id: "n2", key: "promo.banner", text: "", state: "choose", candidateCount: 0 },
  { id: "n3", key: "checkout.title", text: "Checkout", state: "linked" },
  { id: "n4", key: "checkout.pay", text: "Pay now", state: "linked" },
];

export const galleryVideoStringsFixture: GalleryString[] = [
  {
    id: "v1",
    key: "tour.list.create",
    text: "Create your first list",
    time: "0:03",
    state: "linked",
  },
  {
    id: "v2",
    key: "tour.list.new",
    text: "Press New list to begin",
    time: "0:08",
    state: "linked",
  },
];

export const galleryUploadsFixture: GalleryUpload[] = [
  { id: "u1", name: "home.png", size: 1_800_000, progress: { state: "done" } },
  {
    id: "u2",
    name: "sign-up-tour.mp4",
    size: 84_000_000,
    progress: { state: "sending", sent: 0.42 },
  },
  { id: "u3", name: "profile.png", size: 950_000, progress: { state: "waiting" } },
  {
    id: "u4",
    name: "button--primary.hlpreview.zip",
    size: 482_000,
    progress: { state: "done" },
    unresolvedCount: 1,
  },
  {
    id: "u5",
    name: "pricing.hlpreview.zip",
    size: 96_000,
    progress: { state: "failed" },
    problem: "The bundle was refused. The previous revision stays live.",
    problems: [
      { code: "resource_missing", path: "index.html", message: '"a.png" is not in the bundle' },
    ],
  },
];

/** The items of a query, as the server picks them. */
export function filterGalleryItems(items: GalleryItem[], { kind }: GalleryQuery) {
  return kind === "all" ? items : items.filter((item) => item.kind === kind);
}
