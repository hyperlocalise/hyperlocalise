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
import type { ZendeskItemKind } from "./constants";

export type ZendeskConnectionSummary = {
  id: string;
  displayName: string;
  subdomain: string;
  helpCenterSubdomain: string;
  clientId: string;
  maskedSecretSuffix: string;
  lastValidatedAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ZendeskClientErrorCode =
  | "zendesk_invalid_credentials"
  | "zendesk_account_not_found"
  | "zendesk_access_denied"
  | "zendesk_request_failed";

export type ZendeskClientError = {
  code: ZendeskClientErrorCode;
  status: number;
  message: string;
  operation: string;
};

export type ZendeskLocales = {
  /** Languages switched on in the help center, in Zendesk's lower-case spelling. */
  locales: string[];
  defaultLocale: string;
};

/** One language's text of an article, section or category. */
export type ZendeskTranslation = {
  locale: string;
  title: string;
  body: string;
  draft: boolean;
  outdated: boolean;
};

export type ZendeskItem = {
  kind: ZendeskItemKind;
  id: string;
  sourceLocale: string;
  /** Section of an article, or category of a section. */
  parentId: string | null;
  /** Section that a section sits in, for nested sections. */
  parentSectionId: string | null;
  /** Name in the source language, for file names. */
  title: string;
  draft: boolean;
  /** Null when Zendesk left the translations out of the list. */
  translations: ZendeskTranslation[] | null;
};

export type ZendeskPage = { items: ZendeskItem[]; nextCursor: string | null };

export type ZendeskHelpCenterDiscovery = ZendeskLocales & {
  sections: Array<{ id: string; name: string; categoryName: string | null }>;
};
