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
/** Read and write access to help center content only. */
export const ZENDESK_OAUTH_SCOPE = "hc:read hc:write";

/** Articles come with their text in every language, so pages are kept small. */
export const ZENDESK_ARTICLES_PAGE_SIZE = 30;

export const ZENDESK_LIST_PAGE_SIZE = 100;

export const ZENDESK_IMPORT_CONCURRENCY = 2;

export const ZENDESK_PUSH_CONCURRENCY = 2;

export const ZENDESK_MAX_RATE_LIMIT_RETRIES = 3;

export const ZENDESK_MAX_RATE_LIMIT_WAIT_SECONDS = 60;

export const ZENDESK_RATE_LIMIT_BASE_DELAY_MS = 1000;

export const ZENDESK_ITEM_KINDS = ["article", "section", "category"] as const;

export type ZendeskItemKind = (typeof ZENDESK_ITEM_KINDS)[number];
