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
/**
 * The icons of our emails, by the name of their picture in `public/images/email`. A picture is a
 * PNG with the icon in its tone on a pale circle, so that it looks the same in every mail app and in
 * dark mode. After adding one here, run `vp run generate:email-images`.
 */
export const EMAIL_ICONS = {
  "approval-blue": "UserCheckIcon",
  "back-amber": "ArrowUUpLeftIcon",
  "billing-amber": "CreditCardIcon",
  "calendar-amber": "CalendarBlankIcon",
  "calendar-blue": "CalendarBlankIcon",
  "overdue-red": "AlarmIcon",
  "chart-blue": "ChartBarIcon",
  "chat-blue": "ChatTextIcon",
  "chat-grey": "ChatTextIcon",
  "coins-amber": "CoinsIcon",
  "coins-red": "CoinsIcon",
  "done-green": "DoneIcon",
  "failed-red": "FailedIcon",
  "flag-amber": "FlagIcon",
  "job-blue": "BriefcaseIcon",
  "people-blue": "UsersIcon",
  "query-green": "TicketIcon",
  "review-amber": "NeedsReviewIcon",
  "stopped-grey": "CancelledIcon",
  "sync-red": "ArrowsClockwiseIcon",
  "urgent-amber": "FireIcon",
  "user-blue": "UserIcon",
  "warning-amber": "WarningIcon",
  "warning-red": "WarningIcon",
  "web-amber": "GlobeIcon",
  "web-green": "GlobeIcon",
  "web-red": "GlobeIcon",
  "webhook-red": "WebhooksLogoIcon",
} as const;

export type EmailIcon = keyof typeof EMAIL_ICONS;
export type EmailTone = "blue" | "amber" | "red" | "green" | "grey";

/** The pale background and the strong color of each tone, on a white card. */
export const EMAIL_TONES: Record<EmailTone, { pale: string; strong: string }> = {
  blue: { pale: "#EFF5FF", strong: "#0A46D8" },
  amber: { pale: "#FFF6DE", strong: "#A34700" },
  red: { pale: "#FFF0F1", strong: "#D3121F" },
  green: { pale: "#ECFDEC", strong: "#0F7A33" },
  grey: { pale: "#F0F1F2", strong: "#4B4E53" },
};

export function toneOfIcon(icon: EmailIcon): EmailTone {
  return icon.slice(icon.lastIndexOf("-") + 1) as EmailTone;
}
