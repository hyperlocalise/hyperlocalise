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
import { orgPath, type GoSvcRequest } from "./go-svc-request";

/** A workspace's own words for one email in one language. Blank texts are ours. */
export type NotificationEmailRecord = {
  type: string;
  /** A language of the app, or `all`. */
  locale: string;
  subject: string;
  message: string;
  revision: number;
  updatedAt: string;
};

/** The words of notification emails on go-svc's `/v1/orgs/{slug}/notification-emails`. */
export class GoSvcNotificationEmailApi {
  constructor(private readonly request: GoSvcRequest) {}

  list(organizationSlug: string, options: GoSvcRequestOptions = {}) {
    return this.request.json<{ notificationEmails: NotificationEmailRecord[] }>(
      orgPath(organizationSlug, "notification-emails"),
      options,
    );
  }

  /** Rejects with `notification_email_changed` when someone else saved it since. */
  save(
    organizationSlug: string,
    { type, locale }: { type: string; locale: string },
    body: { subject: string; message: string; expectedRevision: number },
    options: GoSvcRequestOptions = {},
  ) {
    return this.request.json<{ notificationEmail: NotificationEmailRecord }>(
      orgPath(organizationSlug, "notification-emails", type, locale),
      { method: "PUT", body, ...options },
    );
  }
}
