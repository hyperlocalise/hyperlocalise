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

import { requireExternalTms } from "@/lib/flags/external-tms-access";
import { crowdinAuth } from "@/lib/providers/adapters/crowdin/crowdin-auth";
import {
  getPhraseUserConnection,
  resolvePhraseUserConnectionSecretMaterial,
} from "@/lib/providers/adapters/phrase/phrase-auth";
import { isPipesTmsCredential } from "@/lib/providers/contracts/pipes-tms-provider";
import {
  API_TOKEN_AUTH_MODE,
  decryptPhraseApiToken,
  OAUTH_AUTH_MODE,
  type ExternalTmsCredential,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";
import { loadTmsMemberSecret } from "@/lib/providers/credentials/tms-member-accounts";

/**
 * The secret a member opens the workspace's TMS with. Each member has an account of their own, except
 * with a Phrase Strings API token, which the workspace shares.
 */
export async function resolveExternalTmsSecretMaterialForActor(input: {
  credential: ExternalTmsCredential;
  organizationId: string;
  actorUserId?: string | null;
}) {
  const { credential, organizationId, actorUserId } = input;
  if (isPipesTmsCredential(credential)) {
    return loadTmsMemberSecret({ credential, actorUserId });
  }

  await requireExternalTms(organizationId);
  if (credential.providerKind === "phrase") {
    if (credential.authMode !== OAUTH_AUTH_MODE) return decryptPhraseApiToken(credential);
    const connection = actorUserId
      ? await getPhraseUserConnection({ organizationId, userId: actorUserId })
      : null;
    if (!connection) {
      throw new Error("phrase_user_connection_required");
    }
    return resolvePhraseUserConnectionSecretMaterial({ connection, baseUrl: credential.baseUrl });
  }

  if (credential.authMode === API_TOKEN_AUTH_MODE) {
    throw new Error("crowdin_legacy_api_token_deprecated");
  }
  const connection = actorUserId
    ? await crowdinAuth.getUserConnection({ organizationId, userId: actorUserId })
    : null;
  if (!connection) {
    throw new Error("crowdin_user_connection_required");
  }

  return crowdinAuth.resolveUserConnectionSecretMaterial({
    connection,
    authMode: credential.authMode ?? OAUTH_AUTH_MODE,
  });
}
