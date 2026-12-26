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
import { HyperlabRequestError } from "@/packages/hyperlab/explaining-failures/request-error";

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
