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
import type { ComponentProps } from "react";
import { expect, fn, screen, userEvent } from "storybook/test";

import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";
import {
  loaded,
  loading,
  notLoaded,
} from "@/packages/releases/browsing-distributions/release-load.fixture";
import { RevokeDistributionDialog } from "@/packages/releases/changing-distributions/distribution-change-dialogs";
import {
  experimentLinkFixture,
  impactFixture,
} from "@/packages/releases/changing-distributions/distribution-impact.fixture";
import { EMPTY_HISTORY_FILTERS } from "@/packages/releases/comparing-releases/release-comparisons";
import {
  historyFixture,
  releaseFixture,
} from "@/packages/releases/comparing-releases/release-comparisons.fixture";
import { ReleaseHistory } from "@/packages/releases/comparing-releases/release-history";
import { DistributionDelivery } from "@/packages/releases/delivering-languages/distribution-delivery";
import { deliveryFixture } from "@/packages/releases/delivering-languages/distribution-delivery.fixture";
import type { LanguageDelivery } from "@/packages/releases/delivering-languages/language-delivery";
import { nextReleaseFixture } from "@/packages/releases/reviewing-releases/release-review.fixture";

import { DistributionDetail } from "./distribution-detail";
import { LinkedExperiments } from "./linked-experiments";
import { PreviousAddresses } from "./previous-addresses";
import { retiredLocationsFixture } from "./retired-locations.fixture";

const impact = loaded(impactFixture);

const unreleased: LanguageDelivery = {
  ...deliveryFixture,
  live: null,
  locales: deliveryFixture.locales.map((locale) => ({
    ...locale,
    isInLiveRelease: false,
    publishedStrings: null,
  })),
};

const languages = (
  delivery: LanguageDelivery,
  props: Partial<Pick<ComponentProps<typeof DistributionDelivery>, "next" | "canEdit">> = {},
) => (
  <DistributionDelivery
    distributionName={liveDistribution.name}
    delivery={delivery}
    next={loaded(nextReleaseFixture)}
    canEdit
    renderEditorLink={(locale) => <a href={`#editor-${locale}`} />}
    renderWithImpact={(render) => render(impact)}
    renderExperimentLink={experimentLinkFixture}
    mappingLink={<a href="#mapping" />}
    onChangeLocale={async () => ({ appliedToLiveRelease: true, cachePurge: "purged" })}
    {...props}
  />
);

const meta = {
  title: "Packages/Releases/Viewing distributions/Detail",
  component: DistributionDetail,
  args: {
    distribution: liveDistribution,
    sourcePaths: ["apps/web/locales/en-US/checkout.json", "apps/web/locales/en-US/home.json"],
    canManage: true,
    delivery: loaded(deliveryFixture),
    liveRelease: releaseFixture(24),
    next: loaded(nextReleaseFixture),
    languages: languages(deliveryFixture),
    releases: (
      <ReleaseHistory
        history={historyFixture}
        isRefreshing={false}
        filters={EMPTY_HISTORY_FILTERS}
        onFiltersChange={fn()}
        onShowMore={fn()}
        onOpenRelease={fn()}
      />
    ),
    connectLink: <a href="#connect" />,
    experiments: <LinkedExperiments impact={impact} renderExperimentLink={experimentLinkFixture} />,
    previousAddresses: (
      <PreviousAddresses
        distribution={{ retiredLocations: retiredLocationsFixture, revokedAt: null }}
        canManage
        onDeleteFiles={async () => undefined}
        onCleanUp={async () => "done"}
      />
    ),
    renderChangeDialog: (change, onClose) =>
      change === "revoke" ? (
        <RevokeDistributionDialog
          distribution={liveDistribution}
          impact={impact}
          renderExperimentLink={experimentLinkFixture}
          onClose={onClose}
          onRevoke={async () => ({
            distribution: liveDistribution,
            cachePurge: "purged",
            cleanup: "done",
          })}
          onChanged={async () => undefined}
        />
      ) : null,
    onOpenSettings: fn(),
    onReview: fn(),
  },
} satisfies Meta<typeof DistributionDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AskToRevoke: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^More actions/ }));
    await userEvent.click(await screen.findByRole("menuitem", { name: "Revoke" }));
    await expect(await screen.findByRole("alertdialog")).toBeInTheDocument();
  },
};

export const NothingReleased: Story = {
  args: {
    distribution: {
      ...liveDistribution,
      manifestUrl: null,
      latestRelease: null,
      unreleasedChanges: [],
    },
    previousAddresses: null,
    experiments: null,
    delivery: loaded(unreleased),
    liveRelease: undefined,
    languages: languages(unreleased),
  },
};

export const Revoked: Story = {
  args: {
    distribution: { ...liveDistribution, manifestUrl: null, revokedAt: "2026-12-02T10:00:00.000Z" },
    languages: languages(deliveryFixture, { next: null, canEdit: false }),
  },
};

/** The page opens at once, and each part fills in. */
export const PartsArriveLater: Story = {
  args: {
    delivery: loading,
    liveRelease: undefined,
    next: loading,
    languages: languages(deliveryFixture, { next: loading }),
  },
};

export const NextReleaseNotLoaded: Story = {
  args: {
    next: notLoaded("The server did not answer."),
    languages: languages(deliveryFixture, { next: notLoaded("The server did not answer.") }),
  },
};

/** Only counts of zero, and no changed settings. */
export const NothingWaits: Story = {
  args: {
    distribution: { ...liveDistribution, unreleasedChanges: [] },
    next: loaded({
      totals: { ...nextReleaseFixture.totals, added: 0, updated: 0, removed: 0 },
      locales: [],
    }),
  },
};

export const LatestReleaseFailed: Story = {
  args: {
    distribution: {
      ...liveDistribution,
      latestRelease: { ...liveDistribution.latestRelease!, sequence: 25, status: "failed" },
    },
  },
};

export const ReadOnly: Story = {
  args: { canManage: false, languages: languages(deliveryFixture, { canEdit: false }) },
};
