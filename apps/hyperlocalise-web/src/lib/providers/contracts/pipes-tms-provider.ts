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
import type { PipesProviderSlug } from "@/lib/pipes/providers";

import type { ExternalTmsProviderKind } from "./external-tms-provider-kind";

/**
 * The TMSs every member opens with an account of their own, kept in WorkOS Pipes. The workspace
 * saves only which one it uses. Crowdin has its own sign-in.
 */
const PIPES_TMS_PROVIDER_KINDS = ["lokalise", "phrase", "smartling"] as const;

export type PipesTmsProviderKind = (typeof PIPES_TMS_PROVIDER_KINDS)[number];

/** Their providers in Pipes. Phrase has one for each data center, see `tmsPipesProvider`. */
export const TMS_PIPES_PROVIDERS = [
  "lokalise",
  "phrase",
  "phrase-us",
  "smartling",
] as const satisfies readonly PipesProviderSlug[];

export type TmsPipesProvider = (typeof TMS_PIPES_PROVIDERS)[number];

/** The hosts a member's account may be used on. */
const TMS_HOSTS: Record<PipesTmsProviderKind, string> = {
  lokalise: "lokalise.com",
  phrase: "memsource.com",
  smartling: "smartling.com",
};

const PHRASE_US_HOST = "us.cloud.memsource.com";

export function isPipesTmsProviderKind(
  kind: ExternalTmsProviderKind,
): kind is PipesTmsProviderKind {
  return (PIPES_TMS_PROVIDER_KINDS as readonly string[]).includes(kind);
}

/** Whether a TMS row belongs to a TMS whose accounts are in Pipes. */
export function isPipesTmsCredential<T extends { providerKind: ExternalTmsProviderKind }>(
  credential: T,
): credential is T & { providerKind: PipesTmsProviderKind } {
  return isPipesTmsProviderKind(credential.providerKind);
}

function hostOf(baseUrl: string) {
  return URL.canParse(baseUrl) ? new URL(baseUrl).hostname.toLowerCase() : null;
}

export function isAllowedPipesTmsBaseUrl(
  providerKind: PipesTmsProviderKind,
  baseUrl: string | null,
): boolean {
  if (!baseUrl?.trim()) return true;
  const host = hostOf(baseUrl);
  const allowed = TMS_HOSTS[providerKind];
  return (
    host !== null &&
    new URL(baseUrl).protocol === "https:" &&
    (host === allowed || host.endsWith(`.${allowed}`))
  );
}

/**
 * The Pipes provider a workspace's members sign in with. A provider in Pipes has one sign-in
 * address, and Phrase's US data center has its own, so that is a provider of its own.
 */
export function tmsPipesProvider(tms: {
  providerKind: PipesTmsProviderKind;
  baseUrl: string | null;
}): TmsPipesProvider {
  if (tms.providerKind === "phrase" && tms.baseUrl && hostOf(tms.baseUrl) === PHRASE_US_HOST) {
    return "phrase-us";
  }
  return tms.providerKind;
}
