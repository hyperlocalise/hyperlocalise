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

import { and, eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import type { OrganizationMembershipRole } from "@/lib/database/types";
import {
  LokaliseApiClient,
  resolveLokaliseBaseUrl,
} from "@/lib/providers/adapters/lokalise/lokalise-api";
import { PhraseTmsApiClient } from "@/lib/providers/adapters/phrase/phrase-tms-api";
import {
  parseSmartlingCredentials,
  SmartlingApiClient,
} from "@/lib/providers/adapters/smartling/smartling-api";

import type { VisualTmsProvider } from "../../schema/types";
import { LokaliseWork } from "./lokalise-work";
import { PhraseWork } from "./phrase-work";
import { SmartlingWork } from "./smartling-work";
import { TmsWorkError, type TmsWork } from "./tms-work";

/** One request to the TMS; uploads and downloads of a few megabytes fit well inside it. */
const REQUEST_TIMEOUT_MS = 60_000;

export const TMS_NAMES: Record<VisualTmsProvider, string> = {
  smartling: "Smartling",
  phrase: "Phrase",
  lokalise: "Lokalise",
};

export type TmsActor = { userId: string; role: OrganizationMembershipRole };
export type TmsSession = { work: TmsWork; actor: TmsActor };

/** Every request stops with the step, or after a minute. */
function fetchFor(signal: AbortSignal | undefined): typeof fetch {
  return (url, init) => {
    const timeout = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    return fetch(url, { ...init, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
  };
}

/** Opens the TMS with the connection of the person who last saved the step. */
export async function openTmsSession(input: {
  organizationId: string;
  provider: VisualTmsProvider;
  tmsProjectId: string;
  workosUserId?: string;
  signal?: AbortSignal;
}): Promise<TmsSession> {
  const name = TMS_NAMES[input.provider];
  const projectId = input.tmsProjectId.trim();
  if (!projectId) {
    throw new TmsWorkError("missing_tms_project", `Enter the ID of the ${name} project.`);
  }
  const notConnected = () =>
    new TmsWorkError(
      `${input.provider}_not_connected`,
      `Connect ${name} in Integrations, then save the workflow again.`,
    );
  if (!input.workosUserId) throw notConnected();

  const [actor] = await db
    .select({ userId: schema.users.id, role: schema.organizationMemberships.role })
    .from(schema.users)
    .innerJoin(
      schema.organizationMemberships,
      eq(schema.organizationMemberships.userId, schema.users.id),
    )
    .where(
      and(
        eq(schema.users.workosUserId, input.workosUserId),
        eq(schema.organizationMemberships.organizationId, input.organizationId),
      ),
    )
    .limit(1);
  if (!actor) throw notConnected();

  const { tryLoadActiveTmsProviderContext } =
    await import("@/lib/providers/jobs/tms-provider-live");
  const context = await tryLoadActiveTmsProviderContext(input.organizationId, {
    actorUserId: actor.userId,
  }).catch(() => null);
  if (!context || context.providerKind !== input.provider) throw notConnected();

  const fetchFn = fetchFor(input.signal);
  const token = context.secretMaterial;
  const { baseUrl } = context.credential;
  switch (input.provider) {
    case "smartling": {
      const client = new SmartlingApiClient({
        credentials: parseSmartlingCredentials(token),
        authBaseUrl: baseUrl ?? undefined,
        fetchFn,
      });
      return { actor, work: new SmartlingWork(client, projectId, input.signal) };
    }
    case "phrase": {
      const client = new PhraseTmsApiClient({ token, baseUrl, fetchFn });
      return { actor, work: new PhraseWork(client, projectId, input.signal) };
    }
    case "lokalise": {
      const client = new LokaliseApiClient({
        token,
        baseUrl: resolveLokaliseBaseUrl(baseUrl),
        fetchFn,
      });
      return { actor, work: new LokaliseWork(client, projectId, input.signal) };
    }
  }
}
