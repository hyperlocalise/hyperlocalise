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

export const MAILCHIMP_CREDENTIALS_INVALID = {
  code: "mailchimp_credentials_invalid" as const,
  message: "Mailchimp rejected this connection. Reconnect in Integrations and try again.",
};

export const MAILCHIMP_TEMPORARILY_UNAVAILABLE = {
  code: "mailchimp_temporarily_unavailable" as const,
  message: "Mailchimp did not accept the request. Wait a moment and try again.",
};

export type MailchimpPingError =
  | typeof MAILCHIMP_CREDENTIALS_INVALID
  | typeof MAILCHIMP_TEMPORARILY_UNAVAILABLE;
