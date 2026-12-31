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
import { eq } from "drizzle-orm";

import { db, schema } from "@/lib/database/client";
import { requireExternalTms } from "@/lib/flags/external-tms-access";
import { getPipesAccountStatus, loadPipesAccessToken, loadPipesApiKey } from "@/lib/pipes/accounts";
import type { PipesConnectionStatus, PipesStatusError } from "@/lib/pipes/types";
import { err, isErr, type Result } from "@/lib/primitives/result/results";
import {
  isAllowedPipesTmsBaseUrl,
  type PipesTmsProviderKind,
  tmsPipesProvider,
} from "@/lib/providers/contracts/pipes-tms-provider";
import type { ExternalTmsCredential } from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

/** What an account belongs to: the workspace's TMS, and the member who opens it. */
type MemberAccountInput = {
  credential: Pick<ExternalTmsCredential, "baseUrl" | "organizationId"> & {
    providerKind: PipesTmsProviderKind;
  };
  actorUserId?: string | null;
};

async function workosUserIdOf(userId: string | null | undefined) {
  if (!userId) return null;
  const [user] = await db
    .select({ workosUserId: schema.users.workosUserId })
    .from(schema.users)
    .where(eq(schema.users.id, userId))
    .limit(1);
  return user?.workosUserId ?? null;
}

/**
 * The secret a member opens the workspace's TMS with: `Bearer <token>` for Lokalise and Phrase, and
 * their key for Smartling. Never log it or send it to the browser.
 *
 * Throws an error whose message is `{provider}_user_connection_required` when the member has no
 * account, `{provider}_user_auth_invalid` when they must sign in again,
 * `provider_base_url_invalid`, or `tms_accounts_unavailable` when WorkOS does not answer.
 */
export async function loadTmsMemberSecret(input: MemberAccountInput): Promise<string> {
  const { providerKind, baseUrl, organizationId } = input.credential;
  await requireExternalTms(organizationId);
  // An admin types the address, and the secret is another member's.
  if (!isAllowedPipesTmsBaseUrl(providerKind, baseUrl)) {
    throw new Error("provider_base_url_invalid");
  }

  const workosUserId = await workosUserIdOf(input.actorUserId);
  if (!workosUserId) throw new Error(`${providerKind}_user_connection_required`);

  const account = {
    provider: tmsPipesProvider({ providerKind, baseUrl }),
    localOrganizationId: organizationId,
    workosUserId,
  };
  const secret =
    providerKind === "smartling"
      ? await loadPipesApiKey(account)
      : await loadPipesAccessToken(account);
  if (isErr(secret)) {
    switch (secret.error.code) {
      case "pipes_not_connected":
        throw new Error(`${providerKind}_user_connection_required`);
      case "pipes_needs_reauthorization":
        throw new Error(`${providerKind}_user_auth_invalid`);
      case "pipes_unavailable":
        throw new Error("tms_accounts_unavailable");
    }
  }
  return providerKind === "smartling" ? secret.value : `Bearer ${secret.value}`;
}

/** Whether a member connected an account of their own to the workspace's TMS. */
export async function getTmsMemberAccountStatus(
  input: MemberAccountInput,
): Promise<Result<PipesConnectionStatus, PipesStatusError>> {
  const workosUserId = await workosUserIdOf(input.actorUserId);
  if (!workosUserId) {
    return err({ code: "pipes_unavailable", message: "This person has no account." });
  }
  return getPipesAccountStatus({
    provider: tmsPipesProvider(input.credential),
    localOrganizationId: input.credential.organizationId,
    workosUserId,
  });
}
