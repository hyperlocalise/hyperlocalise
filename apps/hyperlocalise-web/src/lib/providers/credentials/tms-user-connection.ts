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
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import { createLogger } from "@/lib/log";
import { isErr } from "@/lib/primitives/result/results";
import { getPhraseUserConnection } from "@/lib/providers/adapters/phrase/phrase-auth";
import { isPipesTmsCredential } from "@/lib/providers/contracts/pipes-tms-provider";
import {
  crowdinUsesPerUserAuth,
  getActiveOrganizationExternalTmsProviderCredentialRow,
  OAUTH_AUTH_MODE,
  PAT_AUTH_MODE,
  type ExternalTmsCredential,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { getTmsMemberAccountStatus } from "@/lib/providers/credentials/tms-member-accounts";
import {
  formatTmsUserConnectProviderLabel,
  type TmsUserConnectCta,
} from "@/lib/providers/credentials/tms-user-connection-shared";

const logger = createLogger("tms-user-connection");

export {
  formatTmsUserConnectProviderLabel,
  isTmsUserConnectionRequiredError,
  tmsUserConnectionRequiredMessage,
} from "@/lib/providers/credentials/tms-user-connection-shared";
export type {
  TmsUserConnectCta,
  TmsUserConnectProviderKind,
} from "@/lib/providers/credentials/tms-user-connection-shared";

type Member = { organizationId: string; userId: string };

function displayNameOf(credential: ExternalTmsCredential) {
  return (
    credential.displayName.trim() || formatTmsUserConnectProviderLabel(credential.providerKind)
  );
}

/** Crowdin and Phrase, whose accounts we keep ourselves. */
async function resolveOwnAppCta(
  { organizationId, userId }: Member,
  credential: ExternalTmsCredential,
): Promise<TmsUserConnectCta> {
  const isPhrase = credential.providerKind === "phrase";
  const needsAccount = isPhrase
    ? credential.authMode === OAUTH_AUTH_MODE
    : crowdinUsesPerUserAuth(credential.authMode);
  if (!needsAccount) return { showConnectCta: false };

  const connection = isPhrase
    ? await getPhraseUserConnection({ organizationId, userId })
    : await crowdinAuth.getUserConnection({ organizationId, userId });
  if (connection) return { showConnectCta: false };
  return {
    showConnectCta: true,
    providerKind: credential.providerKind,
    providerDisplayName: displayNameOf(credential),
    connectMethod: credential.authMode === PAT_AUTH_MODE ? "pat" : "oauth",
  };
}

/**
 * Whether the signed-in user should connect an account of their own to the workspace's TMS, as far
 * as our database knows. `undefined` when only WorkOS knows, so that a page does not wait for it.
 */
export async function getStoredTmsUserConnectCta(
  member: Member,
): Promise<TmsUserConnectCta | undefined> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(
    member.organizationId,
  );
  if (!credential) return { showConnectCta: false };
  return isPipesTmsCredential(credential) ? undefined : resolveOwnAppCta(member, credential);
}

/** Whether the signed-in user should connect an account of their own to the workspace's TMS. */
export async function getTmsUserConnectCtaState(member: Member): Promise<TmsUserConnectCta> {
  const credential = await getActiveOrganizationExternalTmsProviderCredentialRow(
    member.organizationId,
  );
  if (!credential) return { showConnectCta: false };
  if (!isPipesTmsCredential(credential)) return resolveOwnAppCta(member, credential);

  const account = {
    providerKind: credential.providerKind,
    providerDisplayName: displayNameOf(credential),
    connectMethod: credential.providerKind === "smartling" ? "pat" : "oauth",
    pipesProvider: credential.providerKind,
  } as const;
  const status = await getTmsMemberAccountStatus({ credential, actorUserId: member.userId });
  if (isErr(status)) {
    // Asking someone who is connected to connect again would be wrong.
    logger.warn(
      {
        organizationId: member.organizationId,
        userId: member.userId,
        providerCredentialId: credential.id,
        errorCode: status.error.code,
      },
      "tms user connect cta hidden: account status unavailable",
    );
    return { showConnectCta: false };
  }
  return status.value.connected && !status.value.needsReauthorization
    ? { showConnectCta: false, account }
    : { showConnectCta: true, ...account };
}
