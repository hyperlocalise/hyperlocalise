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
import type { HyperlabExperimentListItem, HyperlabOtaDistribution } from "./experiment";

export const storyExperiment: HyperlabExperimentListItem = {
  id: "experiment-1",
  name: "France homepage banner",
  status: "active",
  kind: "ab",
  audienceId: null,
  rolloutPercentage: 10000,
  startAt: "2026-09-01T00:00:00.000Z",
  endAt: "2036-09-01T00:00:00.000Z",
  timezone: "Europe/Paris",
  createdAt: "2026-08-12T02:00:00.000Z",
  updatedAt: "2026-09-08T04:30:00.000Z",
  projectIds: [],
  audienceName: null,
  controlDistributionName: null,
  variants: [],
};

export const storyDistributions: HyperlabOtaDistribution[] = [
  {
    id: "distribution-1",
    name: "Checkout strings",
    hash: "a".repeat(32),
    branch: "main",
    format: "json",
    projectId: "project-1",
    projectName: "Store",
    destinationName: null,
    releaseSequence: 4,
    locales: ["fr-FR", "ja-JP"],
  },
  {
    id: "distribution-2",
    name: "Checkout trial strings",
    hash: "b".repeat(32),
    branch: "trial",
    format: "json",
    projectId: "project-1",
    projectName: "Store",
    destinationName: null,
    releaseSequence: 1,
    locales: ["fr-FR"],
  },
];
