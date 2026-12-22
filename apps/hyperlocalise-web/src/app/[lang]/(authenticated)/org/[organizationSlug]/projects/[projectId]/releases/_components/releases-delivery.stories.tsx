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

import { deliveryDistribution, deliveryFixture } from "./distribution-delivery.fixture";
import { ReleasesOverviewPageContent } from "./releases-overview-page-content";

const API = "*/api/orgs/acme/projects/project_1/ota-distributions";

function handlers(delivery = deliveryFixture) {
  return [
    http.get(API, () =>
      HttpResponse.json({
        distributions: [deliveryDistribution],
        files: [{ id: "file_1", sourcePath: "checkout.json", branchName: "main" }],
        branches: [{ name: "main", title: null }],
        locales: deliveryDistribution.locales,
        destinations: [],
        hostedPublicBaseUrl: "https://ota.example",
      }),
    ),
    http.get(`${API}/dist_1/delivery`, () => HttpResponse.json({ delivery })),
    http.patch(`${API}/dist_1/locales/:locale`, () =>
      HttpResponse.json(
        { error: "availability_not_applied", message: "The manifest could not be updated." },
        { status: 502 },
      ),
    ),
    http.get(`${API}/dist_1/impact`, () =>
      HttpResponse.json({ impact: { live: null, experiments: [] } }),
    ),
  ];
}

const at = (view: string) => ({
  nextjs: {
    appDirectory: true,
    navigation: {
      pathname: "/org/acme/projects/project_1/releases",
      query: { distribution: "dist_1", view },
    },
  },
});

const meta = {
  title: "App/Releases/Delivery",
  component: ReleasesOverviewPageContent,
  parameters: { layout: "fullscreen", msw: { handlers: handlers() }, ...at("delivery") },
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

export const Availability: Story = {};

export const LastLanguage: Story = {
  parameters: {
    msw: {
      handlers: handlers({
        ...deliveryFixture,
        locales: deliveryFixture.locales.map((locale) => ({
          ...locale,
          isEnabled: locale.locale === "fr-FR",
        })),
      }),
    },
  },
};

export const Mapping: Story = { parameters: at("mapping") };
