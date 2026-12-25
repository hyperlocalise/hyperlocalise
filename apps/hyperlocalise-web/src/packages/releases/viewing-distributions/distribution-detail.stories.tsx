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
import { expect, fn, screen, userEvent } from "storybook/test";

import { liveDistribution } from "@/packages/releases/browsing-distributions/distribution.fixture";
import { loaded } from "@/packages/releases/browsing-distributions/release-load.fixture";
import { RevokeDistributionDialog } from "@/packages/releases/changing-distributions/distribution-change-dialogs";
import {
  experimentLinkFixture,
  impactFixture,
} from "@/packages/releases/changing-distributions/distribution-impact.fixture";

import { DistributionDetail } from "./distribution-detail";
import { LinkedExperiments } from "./linked-experiments";
import { PreviousAddresses } from "./previous-addresses";
import { retiredLocationsFixture } from "./retired-locations.fixture";

const impact = loaded(impactFixture);

const meta = {
  title: "Packages/Releases/Viewing distributions/Detail",
  component: DistributionDetail,
  args: {
    distribution: liveDistribution,
    sourcePaths: ["apps/web/locales/en-US/checkout.json"],
    canManage: true,
    view: "overview",
    renderActivityLink: (link) => <a href="#activity" {...link} />,
    history: null,
    delivery: null,
    integration: null,
    readiness: null,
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
    onViewChange: fn(),
    onBack: fn(),
    onOpenSettings: fn(),
    onReview: fn(),
  },
} satisfies Meta<typeof DistributionDetail>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};

export const AskToRevoke: Story = {
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("button", { name: /^Revoke/ }));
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
  },
};

export const Revoked: Story = {
  args: {
    distribution: { ...liveDistribution, manifestUrl: null, revokedAt: "2026-12-02T10:00:00.000Z" },
  },
};
