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
import { randomUUID } from "node:crypto";

import type { Page } from "playwright";
import type { MessageDescriptor } from "react-intl";

import { canvaOauthConsentMessages } from "@/app/[lang]/(authenticated)/connect/canva/oauth/canva-oauth-consent.messages";
import { figmaOauthConsentMessages } from "@/app/[lang]/(authenticated)/connect/figma/oauth/figma-oauth-consent.messages";
import { figmaOauthCallbackMessages } from "@/app/connect/figma/oauth/callback/figma-oauth-callback.messages";

import { fetchCanvaSession } from "../../../../canva-app/src/intents/design_editor/hyperlocalise-client";
import {
  buildFigmaAuthorizeUrl,
  createFigmaOauthHandoff,
  createPkceChallenge,
  createPkceVerifier,
  exchangeFigmaAuthorizationCode,
  fetchFigmaIntegrationHealth,
  figmaOAuthRedirectUri,
  pollFigmaOauthHandoff,
  refreshFigmaAccessToken,
} from "../../../../figma-plugin/src/figma-oauth";
import { fetchFigmaSession } from "../../../../figma-plugin/src/hyperlocalise-client";
import { E2E_BASE_URL, e2eUrl } from "../constants";
import { submitEmulatorLogin } from "../fixtures/browser";
import type { EmulatorIdentity } from "./emulator-identity";
import { uiText } from "./ui-text";

const PAGE_TIMEOUT_MS = 60_000;

export type PluginTokens = { accessToken: string; refreshToken: string };

/** A sign-in the plugin started. The person goes on with it in the browser, at `authorizeUrl`. */
type SignInAttempt = {
  authorizeUrl: string;
  codeVerifier: string;
  redirectUri: string;
  /** Where the browser sends a code that comes back. */
  state: string;
  /** With what the plugin asks for that code. Canva reads it from the address instead. */
  readKey?: string;
};

type SignInAnswer = { code: string } | { error: string };

/** One of our design plugins, played over HTTP. A refused call rejects with our API's error code. */
export type DesignPlugin = {
  allow: MessageDescriptor;
  deny: MessageDescriptor;
  /** Shown to a person who may not connect the plugin to any workspace. */
  noWorkspaces: MessageDescriptor;
  start(): Promise<SignInAttempt>;
  /** What came back after the person chose Allow or Deny. */
  readAnswer(page: Page, attempt: SignInAttempt): Promise<SignInAnswer>;
  exchange(
    attempt: Pick<SignInAttempt, "codeVerifier" | "redirectUri">,
    code: string,
  ): Promise<PluginTokens>;
  refresh(refreshToken: string): Promise<PluginTokens>;
  revoke(token: string): Promise<void>;
  /** The ids of the projects the plugin offers. */
  listProjects(accessToken: string): Promise<string[]>;
};

type TokenAnswer = { access_token: string; refresh_token: string };

function toTokens(answer: TokenAnswer): PluginTokens {
  return { accessToken: answer.access_token, refreshToken: answer.refresh_token };
}

async function figmaClientId() {
  const { figmaOauthClientId } = await fetchFigmaIntegrationHealth(E2E_BASE_URL);
  if (!figmaOauthClientId) {
    throw new Error("The web app has no FIGMA_OAUTH_CLIENT_ID");
  }
  return figmaOauthClientId;
}

/** The Figma plugin, with its own code. */
export const figmaPlugin: DesignPlugin = {
  allow: figmaOauthConsentMessages.allow,
  deny: figmaOauthConsentMessages.deny,
  noWorkspaces: figmaOauthConsentMessages.noWorkspaces,
  async start() {
    const clientId = await figmaClientId();
    const { readKey, writeKey } = await createFigmaOauthHandoff(E2E_BASE_URL);
    const codeVerifier = createPkceVerifier();
    const redirectUri = figmaOAuthRedirectUri(E2E_BASE_URL);
    return {
      authorizeUrl: buildFigmaAuthorizeUrl({
        appUrl: E2E_BASE_URL,
        clientId,
        redirectUri,
        codeChallenge: await createPkceChallenge(codeVerifier),
        state: writeKey,
      }),
      codeVerifier,
      redirectUri,
      state: writeKey,
      readKey,
    };
  },
  async readAnswer(page, { redirectUri, readKey }) {
    await page.waitForURL((url) => url.href.startsWith(redirectUri), { timeout: PAGE_TIMEOUT_MS });
    // The page passes the answer on before it says so.
    await page
      .getByRole("button", { name: uiText(figmaOauthCallbackMessages.closeTab) })
      .waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
    return pollFigmaOauthHandoff({ appUrl: E2E_BASE_URL, readKey: readKey! });
  },
  async exchange({ codeVerifier, redirectUri }, code) {
    return toTokens(
      await exchangeFigmaAuthorizationCode({
        appUrl: E2E_BASE_URL,
        clientId: await figmaClientId(),
        code,
        codeVerifier,
        redirectUri,
      }),
    );
  },
  async refresh(refreshToken) {
    const clientId = await figmaClientId();
    return toTokens(
      await refreshFigmaAccessToken({ appUrl: E2E_BASE_URL, clientId, refreshToken }),
    );
  },
  async revoke(token) {
    await oauthPost("/api/oauth/figma/revoke", { token, client_id: await figmaClientId() });
  },
  async listProjects(accessToken) {
    const { projects } = await fetchFigmaSession({ appUrl: E2E_BASE_URL, auth: { accessToken } });
    return projects.map(({ id }) => id).sort();
  },
};

function requireSetting(name: string) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is not set: see e2e/e2e.env`);
  }
  return value;
}

/** Canva proves who it is with the client's secret, in the `Authorization` header. */
function canvaClientHeaders() {
  const credentials = `${requireSetting("CANVA_OAUTH_CLIENT_ID")}:${requireSetting("CANVA_OAUTH_CLIENT_SECRET")}`;
  return { Authorization: `Basic ${Buffer.from(credentials).toString("base64")}` };
}

/** Posts a form to one of our OAuth routes. Rejects with the error it answers. */
async function oauthPost(
  path: string,
  form: Record<string, string>,
  headers: Record<string, string> = {},
) {
  const response = await fetch(e2eUrl(path), {
    method: "POST",
    headers,
    body: new URLSearchParams(form),
  });
  const text = await response.text();
  const answer = text ? (JSON.parse(text) as TokenAnswer & { error?: string }) : undefined;
  if (!response.ok) {
    throw new Error(answer?.error ?? `${path} answered ${response.status}`);
  }
  return answer;
}

async function canvaTokens(form: Record<string, string>) {
  return toTokens((await oauthPost("/api/oauth/canva/token", form, canvaClientHeaders()))!);
}

/** The Canva app. Canva itself signs the person in, so only what comes after is the app's code. */
export const canvaApp: DesignPlugin = {
  allow: canvaOauthConsentMessages.allow,
  deny: canvaOauthConsentMessages.deny,
  noWorkspaces: canvaOauthConsentMessages.noWorkspaces,
  async start() {
    const codeVerifier = createPkceVerifier();
    const redirectUri = requireSetting("CANVA_OAUTH_REDIRECT_URI");
    const state = randomUUID();
    const url = new URL(e2eUrl("/api/oauth/canva/authorize"));
    url.search = new URLSearchParams({
      response_type: "code",
      client_id: requireSetting("CANVA_OAUTH_CLIENT_ID"),
      redirect_uri: redirectUri,
      code_challenge: await createPkceChallenge(codeVerifier),
      code_challenge_method: "S256",
      scope: "canva",
      state,
    }).toString();
    return { authorizeUrl: url.href, codeVerifier, redirectUri, state };
  },
  async readAnswer(page, { redirectUri, state }) {
    // Canva would be at this address. Nothing is, so read the answer from the request itself.
    const request = await page.waitForRequest((sent) => sent.url().startsWith(redirectUri), {
      timeout: PAGE_TIMEOUT_MS,
    });
    const answer = new URL(request.url()).searchParams;
    if (answer.get("state") !== state) {
      throw new Error(`The browser came back for another sign-in: ${answer}`);
    }
    const code = answer.get("code");
    return code ? { code } : { error: answer.get("error") ?? "no code and no error" };
  },
  async exchange({ codeVerifier, redirectUri }, code) {
    return canvaTokens({
      grant_type: "authorization_code",
      code,
      code_verifier: codeVerifier,
      redirect_uri: redirectUri,
    });
  },
  async refresh(refreshToken) {
    return canvaTokens({ grant_type: "refresh_token", refresh_token: refreshToken });
  },
  async revoke(token) {
    await oauthPost("/api/oauth/canva/revoke", { token }, canvaClientHeaders());
  },
  async listProjects(accessToken) {
    const { projects } = await fetchCanvaSession({ accessToken });
    return projects.map(({ id }) => id).sort();
  },
};

/**
 * Opens a sign-in in the browser. A person who is signed out signs in first, and must come back to
 * the consent page.
 */
export async function openConsentPage(
  page: Page,
  attempt: SignInAttempt,
  signedOutPerson?: EmulatorIdentity,
) {
  await page.goto(attempt.authorizeUrl, {
    waitUntil: "domcontentloaded",
    timeout: PAGE_TIMEOUT_MS,
  });
  if (signedOutPerson) {
    await submitEmulatorLogin(
      page,
      signedOutPerson.email,
      signedOutPerson.workosOrganizationId || undefined,
    );
  }
}

/** Selects Allow or Deny on the open consent page, and returns what the plugin gets. */
export async function answerConsent(
  page: Page,
  plugin: DesignPlugin,
  attempt: SignInAttempt,
  choice: "allow" | "deny",
) {
  const button = page.getByRole("button", { name: uiText(plugin[choice]), exact: true });
  await button.waitFor({ state: "visible", timeout: PAGE_TIMEOUT_MS });
  const [answer] = await Promise.all([plugin.readAnswer(page, attempt), button.click()]);
  return answer;
}

/** Starts a sign-in, allows it, and returns the code before the plugin uses it. */
export async function getSignInCode(
  page: Page,
  plugin: DesignPlugin,
  signedOutPerson?: EmulatorIdentity,
) {
  const attempt = await plugin.start();
  await openConsentPage(page, attempt, signedOutPerson);
  const answer = await answerConsent(page, plugin, attempt, "allow");
  if (!("code" in answer)) {
    throw new Error(`Allow gave no code: ${answer.error}`);
  }
  return { attempt, code: answer.code };
}

/** Connects the plugin as the person in the browser, or as one who is signed out. */
export async function signInPlugin(
  page: Page,
  plugin: DesignPlugin,
  signedOutPerson?: EmulatorIdentity,
): Promise<PluginTokens> {
  const { attempt, code } = await getSignInCode(page, plugin, signedOutPerson);
  return plugin.exchange(attempt, code);
}
