"use client";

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
import { useMemo } from "react";

import type { HyperlabGoSvcClient } from "@/lib/go-svc/go-svc-client";
import { useGoSvcClient } from "@/lib/go-svc/use-go-svc-client";
import type { HyperlabAudience } from "@/packages/hyperlab/building-audiences/audience";
import type {
  HyperlabFlag,
  HyperlabFlagConfig,
  HyperlabAssignment,
} from "@/packages/hyperlab/editing-flags/flag";
import type {
  HyperlabExperiment,
  HyperlabExperimentListItem,
  HyperlabVariant,
  HyperlabVariantOta,
  HyperlabOtaDistribution,
  HyperlabAllocation,
  HyperlabIssueCode,
  HyperlabIssue,
  HyperlabReadiness,
} from "@/packages/hyperlab/running-experiments/experiment";

export type { HyperlabGoSvcClient };
export type {
  HyperlabAudience,
  HyperlabFlag,
  HyperlabFlagConfig,
  HyperlabAssignment,
  HyperlabExperiment,
  HyperlabExperimentListItem,
  HyperlabVariant,
  HyperlabVariantOta,
  HyperlabOtaDistribution,
  HyperlabAllocation,
  HyperlabIssueCode,
  HyperlabIssue,
  HyperlabReadiness,
};

export function useHyperlabClient(): HyperlabGoSvcClient {
  const { client } = useGoSvcClient();
  return useMemo(() => client.hyperlab, [client]);
}

export const hyperlabQueryKeys = {
  flags: (organizationSlug: string) => ["hyperlab-flags", organizationSlug] as const,
  flag: (organizationSlug: string, flagId: string) =>
    ["hyperlab-flag", organizationSlug, flagId] as const,
  experiments: (organizationSlug: string) => ["hyperlab-experiments", organizationSlug] as const,
  experiment: (organizationSlug: string, experimentId: string) =>
    ["hyperlab-experiment", organizationSlug, experimentId] as const,
  audiences: (organizationSlug: string) => ["hyperlab-audiences", organizationSlug] as const,
  audience: (organizationSlug: string, audienceId: string) =>
    ["hyperlab-audience", organizationSlug, audienceId] as const,
  /** Every experiment's readiness, so a shared change can refresh them together. */
  readiness: (organizationSlug: string, experimentId: string) =>
    ["hyperlab-readiness", organizationSlug, experimentId] as const,
  activity: (organizationSlug: string, experimentId: string) =>
    ["hyperlab-experiment-activity", organizationSlug, experimentId] as const,
  assignments: (organizationSlug: string) => ["hyperlab-assignments", organizationSlug] as const,
  keys: (organizationSlug: string) => ["hyperlab-keys", organizationSlug] as const,
  otaDistributions: (organizationSlug: string) =>
    ["hyperlab-ota-distributions", organizationSlug] as const,
};

/** A refused request. `code` is the API's stable error code; `details` its structured context. */
export class HyperlabRequestError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string | null,
    readonly details: unknown,
  ) {
    super(message);
    this.name = "HyperlabRequestError";
  }
}

export async function readHyperlabJson<T>(response: Response, fallbackMessage: string): Promise<T> {
  const body = (await response.json().catch(() => ({}))) as T & {
    message?: string;
    error?: string;
    details?: unknown;
  };
  if (!response.ok) {
    throw new HyperlabRequestError(
      body.message || body.error || fallbackMessage,
      response.status,
      body.error ?? null,
      body.details,
    );
  }
  return body;
}

/** One variant that uses a shared audience or flag. */
export type HyperlabUsageVariant = {
  id: string;
  key: string;
  rolloutPercentage: number;
  isControl: boolean;
  /** Set for a flag: the link between the flag and this variant. */
  assignmentId: string | null;
  enabled: boolean | null;
  payload: unknown;
  distribution: {
    id: string;
    name: string;
    branchName: string;
    projectId: string;
    releaseSequence: number | null;
  } | null;
  /** The variant links a distribution of a project this member cannot open. */
  distributionHidden: boolean;
};

export type HyperlabUsageExperiment = {
  id: string;
  name: string;
  status: HyperlabExperiment["status"];
  startAt: string;
  endAt: string;
  audienceName: string | null;
  /** The experiment itself uses the audience, not only some of its variants. */
  wholeExperiment: boolean;
  variants: HyperlabUsageVariant[];
  projects: { id: string; name: string }[];
  /** Projects this member cannot open. The API does not say which. */
  hiddenProjectCount: number;
};

/** What uses a shared audience or flag, drafts and archived experiments included. */
export type HyperlabUsage = {
  /** Changes with the experiments that use the item, so a save can tell its review is outdated. */
  revision: string;
  experiments: HyperlabUsageExperiment[];
};

/** `usage` is missing only from an API older than this page. */
export type HyperlabAudienceListItem = HyperlabAudience & { usage?: HyperlabUsage };
export type HyperlabFlagListItem = HyperlabFlag & {
  usage?: HyperlabUsage;
  /** The start of an always-on setting's JSON value. */
  configPreview?: string | null;
};

export type HyperlabVisitorResult = {
  outcome: "matched" | "outside_audience" | "outside_traffic";
  delivery: "draft" | "archived" | "scheduled" | "running" | "ended";
  variant: { id: string; key: string } | null;
  flags: {
    key: string;
    enabled: boolean;
    value: unknown;
    answeredBy: { id: string; name: string } | null;
  }[];
  pack: {
    status: "served" | "locale_missing" | "unpublished" | "revoked" | "flag_off";
    distributionId: string;
    name: string;
    hash: string;
    baseUrl: string | null;
    format: string;
    sequence: number | null;
    locale: string | null;
    locales: string[];
  } | null;
};

export type HyperlabClientKey = {
  id: string;
  name: string;
  keyPrefix: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
  createdAt: string;
  secret?: string;
};
