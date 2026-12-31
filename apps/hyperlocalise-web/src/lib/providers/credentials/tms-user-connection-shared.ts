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
import { ApiResponseError } from "@/lib/api-error";
import { GoSvcClientError } from "@/lib/go-svc/go-svc-request";
import type { PipesTmsProviderKind } from "@/lib/providers/contracts/pipes-tms-provider";

/** Providers that every member opens with an account of their own. */
export type TmsUserConnectProviderKind = "crowdin" | "phrase" | "lokalise" | "smartling";

/** The account a member connects, and how. */
export type TmsUserAccount = {
  providerKind: TmsUserConnectProviderKind;
  providerDisplayName: string;
  /** `pat`: they paste a token or key. */
  connectMethod: "oauth" | "pat";
  /** Where the account is kept, unless that is with us (Crowdin and Phrase). */
  pipesProvider?: PipesTmsProviderKind;
};

export type TmsUserConnectCta =
  | {
      showConnectCta: false;
      /** Their connected account, so they can connect again when the TMS refuses it. */
      account?: TmsUserAccount;
    }
  | ({ showConnectCta: true } & TmsUserAccount);

const DEFAULT_PROVIDER_LABELS: Record<TmsUserConnectProviderKind, string> = {
  crowdin: "Crowdin",
  phrase: "Phrase",
  lokalise: "Lokalise",
  smartling: "Smartling",
};

export function formatTmsUserConnectProviderLabel(providerKind: TmsUserConnectProviderKind) {
  return DEFAULT_PROVIDER_LABELS[providerKind];
}

export function tmsUserConnectionRequiredMessage(
  providerKind: TmsUserConnectProviderKind,
  resource: "projects" | "jobs" | "files",
) {
  const label = formatTmsUserConnectProviderLabel(providerKind);
  return `Connect ${label} to view provider ${resource}.`;
}

const CONNECTION_REQUIRED_CODES = new Set([
  "crowdin_user_connection_required",
  "crowdin_user_connection_auth_mode_mismatch",
  "lokalise_auth_invalid",
  "lokalise_user_auth_invalid",
  "lokalise_user_connection_required",
  "phrase_auth_invalid",
  "phrase_user_auth_invalid",
  "phrase_user_connection_required",
  "smartling_auth_invalid",
  "smartling_user_auth_invalid",
  "smartling_user_connection_required",
  // go-svc says this for a member who has no account.
  "tms_not_connected",
]);

/** API error codes that mean the member must connect their account, or connect it again. */
export function isTmsUserConnectionRequiredError(error: unknown) {
  if (!(error instanceof ApiResponseError || error instanceof GoSvcClientError)) return false;
  return error.code !== null && CONNECTION_REQUIRED_CODES.has(error.code);
}
