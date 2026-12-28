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
import type {
  HyperlabAudienceListItem,
  HyperlabFlagListItem,
} from "@/packages/hyperlab/browsing-library/library-item";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type {
  HyperlabAssignment,
  HyperlabFlag,
  HyperlabFlagConfig,
} from "@/packages/hyperlab/editing-flags/flag";
import type { HyperlabClientKey } from "@/packages/hyperlab/managing-keys/key";
import type {
  HyperlabAllocation,
  HyperlabExperiment,
  HyperlabExperimentListItem,
  HyperlabOtaDistribution,
  HyperlabVariant,
} from "@/packages/hyperlab/running-experiments/experiment";
import type { HyperlabUsage } from "@/packages/hyperlab/tracking-usage/usage";

export const hyperlabOrganizationSlug = "acme";

const createdAt = "2026-08-12T02:00:00.000Z";
const updatedAt = "2026-09-08T04:30:00.000Z";

export const hyperlabJapanAudience: HyperlabAudience = {
  id: "33333333-3333-4333-8333-333333333333",
  name: "Visitors in Japan",
  description: "People browsing from Japan",
  criterion: {
    type: "attribute",
    name: "country",
    match: "exact",
    value: "JP",
  },
  createdAt,
  updatedAt,
};

export const hyperlabPaidAudience: HyperlabAudience = {
  id: "44444444-4444-4444-8444-444444444444",
  name: "Paid plans",
  description: "Visitors on a paid plan",
  criterion: {
    type: "attribute",
    name: "plan",
    match: "exact",
    value: "pro",
  },
  createdAt,
  updatedAt,
};

export const hyperlabCheckoutFlag: HyperlabFlag = {
  id: "55555555-5555-4555-8555-555555555555",
  key: "japan-checkout-cta",
  description: "Japan checkout button",
  kind: "experiment",
  createdAt,
  updatedAt,
};

export const hyperlabThemeFlag: HyperlabFlag = {
  id: "66666666-6666-4666-8666-666666666666",
  key: "homepage-theme",
  description: "Homepage theme",
  kind: "config",
  createdAt,
  updatedAt,
};

export const hyperlabThemeConfig: HyperlabFlagConfig = {
  flagId: hyperlabThemeFlag.id,
  value: { palette: "grove" },
};

export const hyperlabAbExperiment: HyperlabExperiment = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Japan checkout headline",
  status: "active",
  kind: "ab",
  audienceId: hyperlabJapanAudience.id,
  rolloutPercentage: 10000,
  startAt: "2026-09-01T00:00:00.000Z",
  endAt: "2027-03-01T08:00:00.000Z",
  timezone: "Asia/Tokyo",
  createdAt,
  updatedAt,
};

export const hyperlabToggleExperiment: HyperlabExperiment = {
  id: "22222222-2222-4222-8222-222222222222",
  name: "France homepage banner",
  status: "draft",
  kind: "toggle",
  audienceId: null,
  rolloutPercentage: 2500,
  startAt: "2026-10-01T07:00:00.000Z",
  endAt: "2026-12-15T16:00:00.000Z",
  timezone: "Europe/Paris",
  createdAt,
  updatedAt,
};

export const hyperlabAbControlVariant: HyperlabVariant = {
  id: "77777777-7777-4777-8777-777777777777",
  experimentId: hyperlabAbExperiment.id,
  key: "control",
  audienceId: null,
  rolloutPercentage: 5000,
  isControl: true,
};

export const hyperlabAbTreatmentVariant: HyperlabVariant = {
  id: "88888888-8888-4888-8888-888888888888",
  experimentId: hyperlabAbExperiment.id,
  key: "new-headline",
  audienceId: null,
  rolloutPercentage: 5000,
  isControl: false,
};

export const hyperlabToggleVariant: HyperlabVariant = {
  id: "99999999-9999-4999-8999-999999999999",
  experimentId: hyperlabToggleExperiment.id,
  key: "control",
  audienceId: null,
  rolloutPercentage: 10000,
  isControl: true,
};

export const hyperlabAbAllocations: HyperlabAllocation[] = [
  { id: "alloc-control", variantId: hyperlabAbControlVariant.id, start: 0, end: 4999 },
  { id: "alloc-treatment", variantId: hyperlabAbTreatmentVariant.id, start: 5000, end: 9999 },
];

export const hyperlabToggleAllocations: HyperlabAllocation[] = [
  { id: "alloc-toggle", variantId: hyperlabToggleVariant.id, start: 0, end: 9999 },
];

export const hyperlabCheckoutAssignment: HyperlabAssignment = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  flagId: hyperlabCheckoutFlag.id,
  variantId: hyperlabAbTreatmentVariant.id,
  enabled: true,
  payload: null,
};

export const hyperlabProductionKey: HyperlabClientKey = {
  id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  name: "Production website",
  keyPrefix: "hlk_prod",
  lastUsedAt: "2026-09-09T11:20:00.000Z",
  revokedAt: null,
  createdAt,
};

export const hyperlabCheckoutPack: HyperlabOtaDistribution = {
  id: "cdcdcdcd-0001-4000-8000-000000000001",
  name: "Checkout strings",
  hash: "a".repeat(32),
  branch: "main",
  format: "json",
  projectId: "prj_store",
  projectName: "Store",
  destinationName: null,
  releaseSequence: 4,
  locales: ["fr-FR", "ja-JP"],
};

export const hyperlabTrialPack: HyperlabOtaDistribution = {
  ...hyperlabCheckoutPack,
  id: "cdcdcdcd-0002-4000-8000-000000000002",
  name: "Checkout trial strings",
  hash: "b".repeat(32),
  branch: "trial",
  releaseSequence: 1,
  locales: ["ja-JP"],
};

export const hyperlabDistributionsFixture = [hyperlabCheckoutPack, hyperlabTrialPack];

export const hyperlabExperimentsFixture: HyperlabExperimentListItem[] = [
  {
    ...hyperlabAbExperiment,
    projectIds: [hyperlabCheckoutPack.projectId],
    audienceName: hyperlabJapanAudience.name,
    controlDistributionName: hyperlabCheckoutPack.name,
    variants: [
      { key: "control", isControl: true, rolloutPercentage: 5000 },
      { key: "new-headline", isControl: false, rolloutPercentage: 5000 },
    ],
  },
  {
    ...hyperlabToggleExperiment,
    projectIds: [],
    audienceName: null,
    controlDistributionName: null,
    variants: [{ key: "control", isControl: true, rolloutPercentage: 10000 }],
  },
];
/** One running experiment uses the audience for every variant. */
export const hyperlabAudienceUsage: HyperlabUsage = {
  revision: "audience-usage-1",
  experiments: [
    {
      id: hyperlabAbExperiment.id,
      name: hyperlabAbExperiment.name,
      status: hyperlabAbExperiment.status,
      startAt: hyperlabAbExperiment.startAt,
      endAt: hyperlabAbExperiment.endAt,
      audienceName: hyperlabJapanAudience.name,
      wholeExperiment: true,
      variants: [],
      projects: [{ id: hyperlabCheckoutPack.projectId, name: "Store" }],
      hiddenProjectCount: 0,
    },
  ],
};

export const hyperlabFlagUsage: HyperlabUsage = {
  revision: "flag-usage-1",
  experiments: hyperlabAudienceUsage.experiments.map((experiment) => ({
    ...experiment,
    wholeExperiment: false,
    variants: [
      {
        id: hyperlabAbTreatmentVariant.id,
        key: hyperlabAbTreatmentVariant.key,
        rolloutPercentage: hyperlabAbTreatmentVariant.rolloutPercentage,
        isControl: false,
        assignmentId: hyperlabCheckoutAssignment.id,
        enabled: true,
        payload: { label: "Buy now" },
        distribution: {
          id: hyperlabTrialPack.id,
          name: hyperlabTrialPack.name,
          branchName: hyperlabTrialPack.branch,
          projectId: hyperlabTrialPack.projectId,
          releaseSequence: hyperlabTrialPack.releaseSequence,
        },
        distributionHidden: false,
      },
    ],
  })),
};

export const hyperlabNoUsage: HyperlabUsage = { revision: "none", experiments: [] };

export const hyperlabAudiencesFixture: HyperlabAudienceListItem[] = [
  { ...hyperlabJapanAudience, usage: hyperlabAudienceUsage },
  { ...hyperlabPaidAudience, usage: hyperlabNoUsage },
];

export const hyperlabFlagsFixture: HyperlabFlagListItem[] = [
  { ...hyperlabCheckoutFlag, usage: hyperlabFlagUsage, configPreview: null },
  { ...hyperlabThemeFlag, usage: hyperlabNoUsage, configPreview: '{"palette": "grove"}' },
];

export const hyperlabAssignmentsFixture = [hyperlabCheckoutAssignment];
export const hyperlabKeysFixture = [hyperlabProductionKey];

export const hyperlabAbExperimentDetail = {
  experiment: hyperlabAbExperiment,
  variants: [hyperlabAbControlVariant, hyperlabAbTreatmentVariant],
  allocations: hyperlabAbAllocations,
};

export const hyperlabToggleExperimentDetail = {
  experiment: hyperlabToggleExperiment,
  variants: [hyperlabToggleVariant],
  allocations: hyperlabToggleAllocations,
};
