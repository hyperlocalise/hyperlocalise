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
import {
  getPhraseUserConnection,
  resolvePhraseUserConnectionSecretMaterial,
} from "@/lib/providers/adapters/phrase/phrase-auth";
import { lokaliseAuth } from "@/lib/providers/adapters/lokalise/lokalise-auth";
import {
  crowdinUsesPerUserAuth,
  OAUTH_AUTH_MODE,
  resolveExternalTmsSecretMaterial,
  type ExternalTmsCredential,
} from "@/lib/providers/credentials/organization-external-tms-provider-credentials";

export async function resolveExternalTmsSecretMaterialForActor(input: {
  credential: ExternalTmsCredential;
  organizationId: string;
  actorUserId?: string | null;
}) {
  if (
    !(
      input.credential.providerKind === "crowdin" &&
      crowdinUsesPerUserAuth(input.credential.authMode)
    ) &&
    !(
      input.credential.providerKind === "phrase" && input.credential.authMode === OAUTH_AUTH_MODE
    ) &&
    !(input.credential.providerKind === "lokalise" && input.credential.authMode === OAUTH_AUTH_MODE)
  ) {
    return resolveExternalTmsSecretMaterial({ credential: input.credential });
  }

  if (!input.actorUserId) {
    throw new Error(`${input.credential.providerKind}_user_connection_required`);
  }

  if (input.credential.providerKind === "phrase") {
    const connection = await getPhraseUserConnection({
      organizationId: input.organizationId,
      userId: input.actorUserId,
    });
    if (!connection) {
      throw new Error("phrase_user_connection_required");
    }

    return resolvePhraseUserConnectionSecretMaterial({
      connection,
      baseUrl: input.credential.baseUrl,
    });
  }

  if (input.credential.providerKind === "lokalise") {
    const connection = await lokaliseAuth.getUserConnection({
      organizationId: input.organizationId,
      userId: input.actorUserId,
    });
    if (!connection) {
      throw new Error("lokalise_user_connection_required");
    }

    return lokaliseAuth.resolveUserConnectionSecretMaterial({ connection });
  }

  const connection = await crowdinAuth.getUserConnection({
    organizationId: input.organizationId,
    userId: input.actorUserId,
  });
  if (!connection) {
    throw new Error("crowdin_user_connection_required");
  }

  return crowdinAuth.resolveUserConnectionSecretMaterial({
    connection,
    authMode: input.credential.authMode ?? OAUTH_AUTH_MODE,
  });
}
