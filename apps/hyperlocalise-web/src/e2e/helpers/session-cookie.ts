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
import { AuthenticationException, type AuthenticationResponse } from "@workos-inc/node";
import { sealData } from "iron-session";
import type { BrowserContext } from "playwright";

import { E2E_BASE_URL } from "../constants";
import { createEmulatorWorkosClient } from "./emulator-client";
import type { EmulatorIdentity } from "./emulator-identity";

/** The cookie AuthKit reads, as `WORKOS_COOKIE_NAME` leaves it when unset. */
const SESSION_COOKIE_NAME = "wos-session";
const ORGANIZATION_SELECTION_REQUIRED = "organization_selection_required";
const DEFAULT_CLIENT_ID = "client_emulator_e2e";

function cookiePassword() {
  const password = process.env.WORKOS_COOKIE_PASSWORD?.trim();
  if (!password) {
    throw new Error(
      "WORKOS_COOKIE_PASSWORD is not set. The e2e config loads it from e2e/e2e.env, and it must match the web app's.",
    );
  }
  return password;
}

/**
 * Signs the identity in with the emulator's password grant, the call AuthKit's callback makes
 * with a code. A person in several workspaces must pick one, so this picks the identity's.
 */
async function authenticate(identity: EmulatorIdentity): Promise<AuthenticationResponse> {
  const workos = createEmulatorWorkosClient();
  const clientId = process.env.WORKOS_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID;
  try {
    return await workos.userManagement.authenticateWithPassword({
      clientId,
      email: identity.email,
      password: identity.password,
    });
  } catch (error) {
    if (
      !(error instanceof AuthenticationException) ||
      error.code !== ORGANIZATION_SELECTION_REQUIRED ||
      !error.pendingAuthenticationToken ||
      !identity.workosOrganizationId
    ) {
      throw error;
    }
    return workos.userManagement.authenticateWithOrganizationSelection({
      clientId,
      organizationId: identity.workosOrganizationId,
      pendingAuthenticationToken: error.pendingAuthenticationToken,
    });
  }
}

/** Signs a person in once more, as on another device, which does not touch the test's browser. */
export async function signInElsewhere(identity: EmulatorIdentity) {
  const { accessToken, refreshToken } = await authenticate(identity);
  return { accessToken, refreshToken };
}

/** Renews a sign-in as the app that has it does. Rejects once the sign-in has ended. */
export async function renewSignIn(refreshToken: string) {
  const { accessToken } =
    await createEmulatorWorkosClient().userManagement.authenticateWithRefreshToken({
      clientId: process.env.WORKOS_CLIENT_ID?.trim() || DEFAULT_CLIENT_ID,
      refreshToken,
    });
  return accessToken;
}

/**
 * An emulator access token for the identity, for calling go-svc as that person with
 * `Authorization: Bearer`, as the browser does.
 */
export async function emulatorAccessToken(identity: EmulatorIdentity) {
  return (await authenticate(identity)).accessToken;
}

/**
 * Puts a signed-in AuthKit session for this identity in the browser context, as
 * `/auth/callback` would after the emulator's login form. The tokens are real emulator tokens,
 * so the web app and go-svc verify them as usual. Flows that test signing in itself use the
 * form instead: see `completeEmulatorLogin`.
 */
export async function setSessionCookie(context: BrowserContext, identity: EmulatorIdentity) {
  const { accessToken, refreshToken, user, impersonator, authenticationMethod } =
    await authenticate(identity);
  // The fields `handleAuth` seals, sealed the same way. The user has dates, which iron-session
  // only takes as text.
  const sealed = await sealData(
    JSON.parse(
      JSON.stringify({ accessToken, refreshToken, user, impersonator, authenticationMethod }),
    ) as Record<string, unknown>,
    { password: cookiePassword(), ttl: 0 },
  );

  await context.clearCookies({ name: SESSION_COOKIE_NAME });
  await context.addCookies([
    {
      name: SESSION_COOKIE_NAME,
      value: sealed,
      url: new URL(E2E_BASE_URL).origin,
      httpOnly: true,
      sameSite: "Lax",
    },
  ]);
}
