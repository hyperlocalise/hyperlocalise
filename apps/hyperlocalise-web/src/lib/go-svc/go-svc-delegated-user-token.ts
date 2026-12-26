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
import { createHmac } from "node:crypto";

/** Matches `delegatedUserToken` in apps/go-svc/delegated-user-token.go. */
const PREFIX = "hlu1.";
const KEY_MESSAGE = "go-svc-delegated-user";
/** Long enough for one request; go-svc refuses anything over five minutes. */
const TTL_SECONDS = 60;

export type GoSvcDelegatedUser = {
  workosUserId: string;
  organizationSlug: string;
};

/**
 * Signs a Bearer token that makes go-svc act as one person in one workspace, with that person's
 * own permissions. Mint it only for someone this server has just authenticated.
 */
export function mintGoSvcDelegatedUserToken(
  cookiePassword: string,
  user: GoSvcDelegatedUser,
  expiresAt = Math.floor(Date.now() / 1000) + TTL_SECONDS,
) {
  const payload = Buffer.from(
    JSON.stringify({ sub: user.workosUserId, org: user.organizationSlug, exp: expiresAt }),
  ).toString("base64url");
  const key = createHmac("sha256", cookiePassword).update(KEY_MESSAGE).digest();
  return `${PREFIX}${payload}.${createHmac("sha256", key).update(payload).digest("base64url")}`;
}
