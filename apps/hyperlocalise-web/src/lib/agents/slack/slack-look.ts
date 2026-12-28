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
import { getLocaleFlagEmoji, getLocaleLabel } from "@/lib/i18n/locales";

/**
 * What our own Slack messages share, so that they read like our emails: a colored circle before what
 * happened, the facts on the next line, and one button. Slack decides the rest.
 */

export type SlackTone = "blue" | "amber" | "red" | "green" | "grey";

/** Always before words that say the same, never the color alone. */
export const SLACK_DOTS: Record<SlackTone, string> = {
  blue: "🔵",
  amber: "🟡",
  red: "🔴",
  green: "🟢",
  grey: "⚪",
};

/** A language with its flag: "🇩🇪 German (Germany)". */
export function slackLanguage(locale: string, readerLocale = "en"): string {
  const flag = getLocaleFlagEmoji(locale);
  const name = getLocaleLabel(locale, readerLocale);
  return flag ? `${flag} ${name}` : name;
}

/** Facts on one line. */
export function slackFacts(facts: readonly (string | null | undefined)[]): string {
  return facts.filter(Boolean).join(" · ");
}

export type SlackButton = { text: string; url: string };

/** Slack cuts off nothing: it refuses a button whose words are longer than this. */
const BUTTON_TEXT_LENGTH = 75;

/** A row with one button that opens a page. */
export function slackButtonBlock({ text, url }: SlackButton) {
  return {
    type: "actions" as const,
    elements: [
      {
        type: "button" as const,
        text: {
          type: "plain_text" as const,
          text: Array.from(text).slice(0, BUTTON_TEXT_LENGTH).join(""),
          emoji: true,
        },
        url,
      },
    ],
  };
}

/** `&`, `<` and `>` start a link or a mention in Slack's own format. */
export function escapeSlackText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
