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
import { expect, screen, userEvent, within } from "storybook/test";

import type { OtaAccessCheck, OtaIntegration } from "@/lib/ota/integration";
import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";
import { historyFixture } from "@/packages/releases/comparing-releases/release-comparisons.fixture";
import { deliveryFixture } from "@/packages/releases/delivering-languages/distribution-delivery.fixture";
import { nextReleaseFixture } from "@/packages/releases/reviewing-releases/release-review.fixture";

import { hyperlabPopulatedMswHandlers } from "../../../../hyperlab/_components/hyperlab-msw-handlers";
import { ReleasesOverviewPageContent } from "./releases-overview-page-content";

const API = "*/api/orgs/acme/projects/project_1/ota-distributions";

function handlers(delivery = deliveryFixture) {
  return [
    http.get(API, () =>
      HttpResponse.json({
        distributions: [liveDistribution],
        files: [{ id: "file_1", sourcePath: "checkout.json", branchName: "main" }],
        branches: [{ name: "main", title: null }],
        locales: liveDistribution.locales,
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
    http.get(`${API}/dist_1/releases`, () =>
      HttpResponse.json({ ...historyFixture, nextCursor: 5 }),
    ),
    http.get(`${API}/dist_1/review`, () => HttpResponse.json({ review: nextReleaseFixture })),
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
  parameters: { layout: "fullscreen", msw: { handlers: handlers() }, ...at("overview") },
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

let isFrenchOff = false;
const withoutFrench = {
  ...deliveryFixture,
  locales: deliveryFixture.locales.map((locale) =>
    locale.locale === "fr-FR" ? { ...locale, isEnabled: false } : locale,
  ),
};

/** The row says that it is saved, and when apps notice. */
export const TurnLanguageOff: Story = {
  parameters: {
    msw: {
      handlers: [
        http.patch(`${API}/dist_1/locales/:locale`, () => {
          isFrenchOff = true;
          return HttpResponse.json({
            delivery: withoutFrench,
            appliedToLiveRelease: true,
            cachePurge: "purged",
          });
        }),
        http.get(`${API}/dist_1/delivery`, () =>
          HttpResponse.json({ delivery: isFrenchOff ? withoutFrench : deliveryFixture }),
        ),
        ...handlers(),
      ],
    },
  },
  beforeEach: () => {
    isFrenchOff = false;
  },
  play: async ({ canvas, canvasElement }) => {
    await userEvent.click(await canvas.findByRole("switch", { name: /Apps can load French/ }));
    const body = within(canvasElement.ownerDocument.body);
    await userEvent.click(await body.findByRole("button", { name: /^Turn off French/ }));
    await expect(
      await canvas.findByText("Saved", { selector: "[data-slot=done-mark]" }),
    ).toBeInTheDocument();
    await expect(
      canvas.getByText(/^Apps stop loading French .*after their next refresh\.$/),
    ).toBeInTheDocument();
  },
};

/** What apps that ask for this language get instead. */
export const TurnOffQuestion: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("switch", { name: /Apps can load French/ }));
    const dialog = within(await screen.findByRole("alertdialog"));
    await expect(dialog.getByText("Affected app requests")).toBeInTheDocument();
  },
};

export const DisplayName: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: /^Actions for French/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Edit display name" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "Display name" }), " (France)");
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByText("The manifest could not be updated.")).toBeInTheDocument();
  },
};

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

let isRuleRemoved = false;
const withoutRule = {
  ...deliveryFixture,
  next: { ...deliveryFixture.next, languageMapping: { ain: "ja-JP", wo: "fr-FR" } },
  mappings: deliveryFixture.mappings.filter(({ alias }) => alias !== "es-419"),
  removedMappings: [{ alias: "es-419", target: "es-ES" }],
};
const ruleResponse = () =>
  HttpResponse.json({ delivery: isRuleRemoved ? withoutRule : deliveryFixture });

/** The rule keeps its place, says what apps get next, and can come back. */
export const MappingRemoved: Story = {
  parameters: {
    ...at("mapping"),
    msw: {
      handlers: [
        http.delete(`${API}/dist_1/language-mapping/:alias`, () => {
          isRuleRemoved = true;
          return ruleResponse();
        }),
        http.post(`${API}/dist_1/language-mapping`, () => {
          isRuleRemoved = false;
          return ruleResponse();
        }),
        http.get(`${API}/dist_1/delivery`, ruleResponse),
        ...handlers(),
      ],
    },
  },
  beforeEach: () => {
    isRuleRemoved = false;
  },
  play: async ({ canvas }) => {
    const remove = async () =>
      userEvent.click(await canvas.findByRole("button", { name: "Remove mapping for es-419" }));
    await remove();
    await userEvent.click(
      await canvas.findByRole("button", { name: "Undo removing the mapping for es-419" }),
    );
    await expect(await canvas.findByText("Restored")).toBeInTheDocument();
    await remove();
    await expect(await canvas.findByText("Removed")).toBeInTheDocument();
    await expect(canvas.getByText(/^After the next release, apps/)).toBeInTheDocument();
  },
};

export const MappingAdded: Story = {
  parameters: at("mapping"),
  play: async ({ canvas }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Add mapping" }));
    const dialog = within(await screen.findByRole("dialog"));
    await userEvent.type(dialog.getByRole("textbox", { name: "App requests" }), "ES_419");
    await userEvent.click(dialog.getByRole("button", { name: /^Use translations from/ }));
    await userEvent.click(await screen.findByRole("option", { name: /French/ }));
    await userEvent.click(dialog.getByRole("button", { name: "Save" }));
    await expect(await dialog.findByText(/matches the existing rule/)).toBeInTheDocument();
    await expect(dialog.getByRole("button", { name: "Edit existing" })).toBeInTheDocument();
  },
};

function integrationHandlers(status: OtaAccessCheck["results"][number]["status"]) {
  const base = `https://cdn.example.com/strings/${liveDistribution.publicHash}`;
  const integration: OtaIntegration = {
    baseUrl: "https://cdn.example.com/strings",
    hosted: false,
    publicHash: liveDistribution.publicHash,
    manifestUrl: `${base}/manifest.json`,
    sequence: 24,
    releasedAt: "2026-11-24T09:30:00.000Z",
    timestamp: 1_795_512_600,
    format: "json",
    locales: ["fr-FR", "es-ES"].map((locale) => ({
      locale,
      files: ["checkout.json", "common.json"].map((name) => ({
        path: `/content/${locale}/${name}`,
        url: `${base}/content/${locale}/${name}`,
      })),
    })),
  };
  return [
    http.get(`${API}/dist_1/integration`, () => HttpResponse.json({ integration })),
    http.get(`${API}/dist_1/access-check/:locale`, () =>
      HttpResponse.json({
        check: { results: [{ url: integration.manifestUrl, status, allowsBrowsers: true }] },
      }),
    ),
    ...handlers(),
  ];
}

export const Integration: Story = {
  parameters: { ...at("integration"), msw: { handlers: integrationHandlers("ok") } },
};

export const IntegrationNoAccess: Story = {
  parameters: { ...at("integration"), msw: { handlers: integrationHandlers("denied") } },
  play: async ({ canvas, userEvent }) => {
    await userEvent.click(await canvas.findByRole("button", { name: "Test access" }));
    await expect(await canvas.findByText("Access denied")).toBeInTheDocument();
  },
};

const library = (tab: string) => ({
  msw: { handlers: hyperlabPopulatedMswHandlers },
  nextjs: {
    appDirectory: true,
    navigation: { pathname: "/org/acme/projects/project_1/releases", query: { tab } },
  },
});

export const AudienceLibrary: Story = { parameters: library("audiences") };

export const FlagLibrary: Story = { parameters: library("flags") };
