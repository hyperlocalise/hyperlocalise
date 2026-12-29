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
import { expect } from "storybook/test";

import type {
  OtaActivityPage,
  OtaReleaseComparison,
  OtaReleaseHistoryItem,
  OtaReleaseHistoryPage,
} from "@/lib/ota/release-history";

import { distributionsFixture } from "@/packages/releases/browsing-distributions/distribution.fixture";
import { deliveryFixture } from "@/packages/releases/delivering-languages/distribution-delivery.fixture";
import { nextReleaseFixture } from "@/packages/releases/reviewing-releases/release-review.fixture";

import { hyperlabPopulatedMswHandlers } from "../../../../hyperlab/_components/hyperlab-msw-handlers";
import { ReleasesOverviewPageContent } from "./releases-overview-page-content";

const API = "*/api/orgs/acme/projects/project_1/ota-distributions";
const WEB = { id: "dist_1", name: "Website production" };
const ADA = { id: "user_1", name: "Ada Lovelace" };
const GRACE = { id: "user_2", name: "Grace Hopper" };

function release(sequence: number, overrides: Partial<OtaReleaseHistoryItem> = {}) {
  return {
    id: `release_${sequence}`,
    sequence,
    status: "success",
    releasedAt: new Date(Date.UTC(2026, 10, sequence, 9, 30)).toISOString(),
    publishedBy: sequence % 2 === 0 ? ADA : GRACE,
    changes: { added: 4, updated: 14, removed: 0, localesChanged: 3, localesTotal: 6 },
    isLive: sequence === 24,
    ...overrides,
  } satisfies OtaReleaseHistoryItem;
}

const history: OtaReleaseHistoryPage = {
  releases: Array.from({ length: 20 }, (_, index) =>
    release(24 - index, index > 16 ? { changes: null, publishedBy: null } : {}),
  ),
  total: 24,
  nextCursor: 5,
  publishers: [ADA, GRACE],
};

const comparison: OtaReleaseComparison = {
  release: release(24),
  previous: release(23),
  status: "ready",
  missingSequences: [],
  diff: {
    format: "json",
    previousFormat: "json",
    totals: { added: 1, updated: 2, removed: 1 },
    locales: [
      { locale: "fr-FR", changes: 3 },
      { locale: "ar", changes: 1 },
    ],
    files: [
      { exportPath: "/checkout.json", changes: 3 },
      { exportPath: "/home.json", changes: 1 },
    ],
    changes: [
      {
        locale: "fr-FR",
        exportPath: "/checkout.json",
        key: "checkout.pay",
        change: "updated",
        before: "Payer",
        after: "Payer maintenant",
      },
      {
        locale: "ar",
        exportPath: "/checkout.json",
        key: "checkout.pay",
        change: "updated",
        before: "ادفع",
        after: "ادفع الآن",
      },
      {
        locale: "fr-FR",
        exportPath: "/checkout.json",
        key: "checkout.gift",
        change: "added",
        before: null,
        after: "Ajouter un message cadeau",
      },
      {
        locale: "fr-FR",
        exportPath: "/home.json",
        key: "home.banner",
        change: "removed",
        before: "Soldes d’été",
        after: null,
      },
    ],
    changesTruncated: false,
  },
};

const activity: OtaActivityPage & { experimentsIncluded: boolean } = {
  activity: [
    {
      category: "publishing",
      id: "release_24",
      at: "2026-11-24T09:30:00.000000Z",
      actor: ADA,
      distribution: WEB,
      release: release(24),
    },
    {
      category: "experiments",
      id: "event_3",
      at: "2026-11-24T08:00:00.000000Z",
      actor: GRACE,
      experiment: { id: "experiment_1", name: "Checkout copy" },
      eventType: "hyperlab_experiment_status_changed",
      part: null,
      status: "active",
    },
    {
      category: "distributions",
      id: "event_2",
      at: "2026-11-23T14:00:00.000000Z",
      actor: GRACE,
      distribution: WEB,
      kind: "updated",
      details: { changedFields: ["name", "locales"] },
    },
    {
      category: "distributions",
      id: "event_1",
      at: "2026-11-23T12:00:00.000000Z",
      actor: null,
      distribution: WEB,
      kind: "moved",
      details: { fromDestination: null, toDestination: "Own bucket" },
    },
  ],
  nextCursor: "older",
  people: [ADA, GRACE],
  experimentsIncluded: true,
};

const list = {
  distributions: [
    {
      ...WEB,
      publicHash: "a".repeat(32),
      format: "json",
      branchName: "main",
      fileIds: ["file_1"],
      locales: ["fr-FR", "ar"],
      destinationId: null,
      destinationName: "Hyperlocalise CDN",
      manifestUrl: `https://ota.example/${"a".repeat(32)}/manifest.json`,
      revokedAt: null,
      latestRelease: { sequence: 24, releasedAt: release(24).releasedAt, status: "success" },
      unreleasedChanges: [],
      retiredLocations: [],
    },
  ],
  files: [{ id: "file_1", sourcePath: "checkout.json", branchName: "main" }],
  branches: [{ name: "main", title: null }],
  locales: ["fr-FR", "ar"],
  destinations: [],
  hostedPublicBaseUrl: "https://ota.example",
};

const handlers = [
  http.get(API, () => HttpResponse.json(list)),
  http.get(`${API}/activity`, () => HttpResponse.json(activity)),
  http.get(`${API}/dist_1/releases`, () => HttpResponse.json(history)),
  http.get(`${API}/dist_1/releases/release_24/comparison`, () => HttpResponse.json({ comparison })),
  http.get(`${API}/dist_1/delivery`, () => HttpResponse.json({ delivery: deliveryFixture })),
  http.get(`${API}/dist_1/review`, () => HttpResponse.json({ review: nextReleaseFixture })),
  http.get(`${API}/dist_1/impact`, () =>
    HttpResponse.json({ impact: { live: null, experiments: [] } }),
  ),
];

const at = (query: Record<string, string>) => ({
  nextjs: {
    appDirectory: true,
    navigation: { pathname: "/org/acme/projects/project_1/releases", query },
  },
});

const meta = {
  title: "App/Releases/History",
  component: ReleasesOverviewPageContent,
  parameters: { layout: "fullscreen", msw: { handlers } },
  args: {
    organizationSlug: "acme",
    projectId: "project_1",
    access: {
      kind: "ready",
      canManageDistributions: true,
      canManageExperiments: true,
      hyperlab: "enabled",
    },
  },
} satisfies Meta<typeof ReleasesOverviewPageContent>;

export default meta;
type Story = StoryObj<typeof meta>;

/** The page as it opens, on its list. */
export const Distributions: Story = {
  parameters: {
    ...at({}),
    msw: {
      handlers: [
        http.get(API, () => HttpResponse.json({ ...list, distributions: distributionsFixture })),
        ...handlers,
        ...hyperlabPopulatedMswHandlers,
      ],
    },
  },
  play: async ({ canvas }) => {
    await expect(
      await canvas.findByRole("link", { name: "Website production" }),
    ).toBeInTheDocument();
  },
};

export const History: Story = {
  parameters: at({ distribution: "dist_1" }),
  play: async ({ canvas }) => {
    await expect((await canvas.findAllByText("Release 24"))[0]).toBeInTheDocument();
    await expect(await canvas.findByText("24 releases")).toBeInTheDocument();
  },
};

export const Comparison: Story = {
  parameters: at({ distribution: "dist_1", view: "history", release: "release_24" }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("maintenant", { selector: "ins" })).toBeInTheDocument();
    await expect(canvas.getAllByText("Not published")).toHaveLength(2);
  },
};

export const Activity: Story = {
  parameters: at({ tab: "activity" }),
  play: async ({ canvas }) => {
    await expect(await canvas.findByText("Load older activity")).toBeInTheDocument();
  },
};
