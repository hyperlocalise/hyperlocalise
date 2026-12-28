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
import type { DistributionImpact, ExperimentLink } from "./distribution-change";

export const impactFixture: DistributionImpact = {
  live: {
    receipt: {
      releaseId: "release_23",
      sequence: 23,
      manifestUrl: "https://ota.example/9f2c4b7a1e5d48c6b3a0f7e2d1c94b86/manifest.json",
    },
  },
  experiments: [
    {
      id: "exp_1",
      name: "Japan checkout headline",
      status: "active",
      startAt: "2026-12-01T00:00:00.000Z",
      endAt: "2099-01-01T00:00:00.000Z",
      variantKeys: ["new-headline"],
    },
    {
      id: "exp_2",
      name: "Shorter onboarding copy for returning visitors in the Nordics",
      status: "draft",
      startAt: "2099-01-01T00:00:00.000Z",
      endAt: "2099-02-01T00:00:00.000Z",
      variantKeys: ["short-copy", "shortest-copy-without-a-name"],
    },
  ],
};

export const experimentLinkFixture = ({ experimentId, ...link }: ExperimentLink) => (
  <a href={`#${experimentId}`} {...link} />
);
