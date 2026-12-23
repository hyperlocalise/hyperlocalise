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
import { crowdinTmsProvider } from "@/lib/providers/adapters/crowdin/crowdin-provider";
import { lokaliseTmsProvider } from "@/lib/providers/adapters/lokalise/lokalise-provider";
import { phraseTmsProvider } from "@/lib/providers/adapters/phrase/phrase-provider";
import { smartlingTmsProvider } from "@/lib/providers/adapters/smartling/smartling-provider";
import type { ExternalTmsProviderKind } from "@/lib/providers/contracts/external-tms-provider-kind";
import {
  isTmsProviderFeatureSupported,
  TmsProvider,
  type TmsProviderFeatureId,
} from "@/lib/providers/contracts/tms-provider";
import type {
  ExternalTmsFileKeyFetcher,
  ExternalTmsProjectFetcher,
} from "@/lib/providers/jobs/tms-provider-types";

export const tmsProviders: Record<ExternalTmsProviderKind, TmsProvider> = {
  crowdin: crowdinTmsProvider,
  phrase: phraseTmsProvider,
  lokalise: lokaliseTmsProvider,
  smartling: smartlingTmsProvider,
};

export function getTmsProvider(providerKind: ExternalTmsProviderKind): TmsProvider {
  return tmsProviders[providerKind];
}

export function getTmsProviderFeature(
  providerKind: ExternalTmsProviderKind,
  featureId: TmsProviderFeatureId,
) {
  return getTmsProvider(providerKind).features[featureId];
}

export function providerSupportsFeature(
  providerKind: ExternalTmsProviderKind,
  featureId: TmsProviderFeatureId,
): boolean {
  return isTmsProviderFeatureSupported(getTmsProviderFeature(providerKind, featureId));
}

export function listTmsProviderParityRows() {
  return Object.values(tmsProviders).flatMap((provider) => provider.getParityRows());
}

function asProjectFetcher(provider: TmsProvider): ExternalTmsProjectFetcher {
  return (input) =>
    provider.fetchProjects({
      organizationId: input.organizationId,
      credential: input.credential,
      secretMaterial: input.secretMaterial,
    });
}

function asFileKeyFetcher(provider: TmsProvider): ExternalTmsFileKeyFetcher {
  return (input) =>
    provider.fetchFileKeys({
      organizationId: input.organizationId,
      projectId: input.projectId,
      externalProjectId: input.externalProjectId,
      credential: input.credential,
      project: input.project,
      secretMaterial: input.secretMaterial,
      branch: input.branch,
    });
}

export const tmsProviderProjectFetchers: Partial<
  Record<ExternalTmsProviderKind, ExternalTmsProjectFetcher>
> = Object.fromEntries(
  Object.entries(tmsProviders).map(([kind, provider]) => [kind, asProjectFetcher(provider)]),
) as Partial<Record<ExternalTmsProviderKind, ExternalTmsProjectFetcher>>;

export const tmsProviderFileKeyFetchers = Object.fromEntries(
  Object.entries(tmsProviders).map(([kind, provider]) => [kind, asFileKeyFetcher(provider)]),
) as Record<ExternalTmsProviderKind, ExternalTmsFileKeyFetcher>;

export function providerSupportsCommentPush(providerKind: ExternalTmsProviderKind): boolean {
  return getTmsProviderFeature(providerKind, "comments.write").state === "implemented";
}
