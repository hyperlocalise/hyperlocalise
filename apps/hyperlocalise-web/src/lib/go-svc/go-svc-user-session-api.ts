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
import type { GoSvcRequestOptions } from "./go-svc-client.types";
import type { GoSvcRequest } from "./go-svc-request";

/** One place where the signed-in person is signed in. */
export type UserSessionSummary = {
  id: string;
  isCurrent: boolean;
  /** The computer a desktop app runs on. Null for a browser. */
  device: { name: string; platform: string } | null;
  userAgent: string | null;
  signedInAt: string;
};

export type SignOutBody = {
  /** Also deletes the changes that the desktop app has not sent yet. */
  eraseUnsent: boolean;
};

export class GoSvcUserSessionApi {
  constructor(private readonly request: GoSvcRequest) {}

  /** This session first, then the newest. */
  async list(options: GoSvcRequestOptions = {}) {
    const { sessions } = await this.request.json<{ sessions: UserSessionSummary[] }>(
      "/v1/me/sessions",
      options,
    );
    return sessions;
  }

  signOut(sessionId: string, body: SignOutBody, options: GoSvcRequestOptions = {}) {
    return this.request.empty(`/v1/me/sessions/${encodeURIComponent(sessionId)}/sign-out`, {
      method: "POST",
      body,
      ...options,
    });
  }

  /** Ends every session but this one, and disconnects the person's MCP agents. */
  signOutOthers(body: SignOutBody, options: GoSvcRequestOptions = {}) {
    return this.request.empty("/v1/me/sessions/sign-out-others", {
      method: "POST",
      body,
      ...options,
    });
  }
}
