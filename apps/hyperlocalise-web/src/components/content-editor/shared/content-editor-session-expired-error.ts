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

import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";

/** AuthKit's words when it cannot refresh the access token, as its token store throws them. */
const REFRESH_FAILED_MESSAGE = "Failed to refresh access token";

/**
 * A save refused because the person's session ended. The editor keeps their text and asks them
 * to sign in again; the save hook has already said so.
 */
export class ContentEditorSessionExpiredError extends Error {
  override readonly name = "ContentEditorSessionExpiredError";
}

/**
 * Whether a go-svc request failed because the session ended: go-svc refused the token (401), the
 * browser had no token to send, or AuthKit could not refresh it.
 */
export function isSessionExpiredError(error: unknown): boolean {
  if (error instanceof GoSvcClientError) {
    return (
      error.status === 401 || error.code === "unauthorized" || error.code === "missing_access_token"
    );
  }
  return error instanceof Error && error.message === REFRESH_FAILED_MESSAGE;
}

/** Where the person signs in again and comes back to this page. */
export function signInAgainUrl(location: Pick<Location, "pathname" | "search" | "hash">) {
  const returnTo = `${location.pathname}${location.search}${location.hash}`;
  return `/auth/sign-in?${new URLSearchParams({ returnTo }).toString()}`;
}
