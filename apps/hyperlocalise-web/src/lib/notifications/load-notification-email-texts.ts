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
import { and, eq, inArray } from "drizzle-orm";

import type { AppLocale } from "@/lib/app-i18n/locales";
import { schema, type DatabaseClient } from "@/lib/database/client";
import type { IssueNotificationType } from "@/lib/database/schema/issue-sheet";

import { EVERY_LANGUAGE, type SavedNotificationEmailText } from "./notification-email-texts";

/** What a workspace wrote for these emails, in one reader's language and for every language. */
export async function loadNotificationEmailTexts(
  {
    organizationId,
    types,
    locale,
  }: { organizationId: string; types: IssueNotificationType[]; locale: AppLocale },
  database: DatabaseClient,
): Promise<SavedNotificationEmailText[]> {
  const texts = schema.notificationEmailTexts;
  return database
    .select({
      type: texts.type,
      locale: texts.locale,
      subject: texts.subject,
      message: texts.message,
    })
    .from(texts)
    .where(
      and(
        eq(texts.organizationId, organizationId),
        inArray(texts.type, types),
        inArray(texts.locale, [locale, EVERY_LANGUAGE]),
      ),
    );
}
