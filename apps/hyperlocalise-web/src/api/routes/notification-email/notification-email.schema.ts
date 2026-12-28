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
import { z } from "zod";

import {
  EMAIL_MESSAGE_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  emailTextProblem,
  isNotificationEmailType,
  NOTIFICATION_EMAIL_LOCALES,
  type NotificationEmailLocale,
} from "@/lib/notifications/notification-email-texts";

const draftFields = {
  type: z.string().refine(isNotificationEmailType),
  locale: z.custom<NotificationEmailLocale>((value) =>
    (NOTIFICATION_EMAIL_LOCALES as readonly unknown[]).includes(value),
  ),
  // A surrogate pair is one character to a person and two here.
  subject: z.string().max(EMAIL_SUBJECT_MAX_LENGTH * 2),
  message: z.string().max(EMAIL_MESSAGE_MAX_LENGTH * 2),
};

export const notificationEmailPreviewSchema = z.object({
  ...draftFields,
  /** One update on its own, or two in a grouped email. */
  layout: z.enum(["single", "grouped"]),
});

export const notificationEmailTestSchema = z
  .object(draftFields)
  .refine(
    ({ type, subject, message }) =>
      emailTextProblem("subject", subject, type) === null &&
      emailTextProblem("message", message, type) === null,
  );

export type NotificationEmailDraft = z.infer<typeof notificationEmailTestSchema>;
