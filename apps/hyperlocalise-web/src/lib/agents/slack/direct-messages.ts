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
import { err, fromThrowableAsync, isErr, ok, type Result } from "@/lib/primitives/result/results";

import {
  escapeSlackText,
  SLACK_DOTS,
  slackButtonBlock,
  slackFacts,
  type SlackButton,
  type SlackTone,
} from "./slack-look";

/** Long enough for Slack, short enough not to hold the request that caused a notification. */
const SLACK_TIMEOUT_MS = 5_000;

export type SlackCallError =
  /** Slack said no, or said nothing useful: what was asked did not happen. */
  | { code: "slack_refused"; slackError: string }
  /** No answer in time: what was asked may have happened. */
  | { code: "slack_no_answer" };

async function callSlack<T>(
  botToken: string,
  method: string,
  params: Record<string, string>,
): Promise<Result<T, SlackCallError>> {
  const answer = await fromThrowableAsync(
    (async () => {
      const response = await fetch(`https://slack.com/api/${method}`, {
        method: "POST",
        headers: { authorization: `Bearer ${botToken}` },
        // A form, because the methods that read don't take JSON.
        body: new URLSearchParams(params),
        redirect: "error",
        signal: AbortSignal.timeout(SLACK_TIMEOUT_MS),
      });
      if (!response.ok) return { ok: false, error: `http_${response.status}` };
      return (await response.json()) as { ok: boolean; error?: string };
    })(),
  );
  if (isErr(answer)) return err({ code: "slack_no_answer" });
  if (!answer.value.ok) {
    return err({ code: "slack_refused", slackError: answer.value.error ?? "unknown" });
  }
  return ok(answer.value as T);
}

/** The person of the Slack workspace who signs in with an email address, or null without one. */
export async function findSlackUserIdByEmail(input: {
  botToken: string;
  email: string;
}): Promise<Result<string | null, SlackCallError>> {
  const found = await callSlack<{ user?: { id?: string } }>(input.botToken, "users.lookupByEmail", {
    email: input.email,
  });
  if (isErr(found)) {
    const { error } = found;
    return error.code === "slack_refused" && error.slackError === "users_not_found"
      ? ok(null)
      : found;
  }
  return ok(found.value.user?.id ?? null);
}

/** One update in a message. */
export type SlackUpdate = {
  /** What happened, before the title: "Overdue". Without it the title is the whole update. */
  status?: { tone: SlackTone; text: string };
  title: string;
  url?: string;
  /** What to know about it, on the next line. */
  facts?: readonly string[];
  /** The words someone wrote. */
  quote?: string | null;
};

type RichText = { type: "text" | "link"; text: string; url?: string; style?: { bold: true } };

/** The lines of one update. A blank line keeps it apart from the next. */
function updateElements({ status, title, url, facts = [], quote }: SlackUpdate, isLast: boolean) {
  const bold = { bold: true } as const;
  const line: RichText[] = [
    ...(status
      ? [
          { type: "text" as const, text: `${SLACK_DOTS[status.tone]} ` },
          { type: "text" as const, text: `${status.text}:`, style: bold },
          { type: "text" as const, text: " " },
        ]
      : []),
    url ? { type: "link", url, text: title, style: bold } : { type: "text", text: title },
  ];
  if (facts.length > 0) line.push({ type: "text", text: `\n${slackFacts(facts)}` });
  if (!quote && !isLast) line.push({ type: "text", text: "\n\n" });
  return [
    { type: "rich_text_section", elements: line },
    ...(quote ? [{ type: "rich_text_quote", elements: [{ type: "text", text: quote }] }] : []),
  ];
}

/**
 * Sends one direct message from the app. The updates go as rich text, in which the names and words
 * of other people stay plain: they can't mention anyone or change the format.
 */
export async function sendSlackDirectMessage(input: {
  botToken: string;
  slackUserId: string;
  updates: readonly SlackUpdate[];
  button?: SlackButton;
}): Promise<Result<void, SlackCallError>> {
  const { updates, button } = input;
  const elements = updates.flatMap((update, index) =>
    updateElements(update, index === updates.length - 1),
  );
  // What a phone or a computer shows when the message comes in.
  const text = updates
    .map(({ status, title }) => (status ? `${status.text}: ${title}` : title))
    .join("\n");
  const sent = await callSlack(input.botToken, "chat.postMessage", {
    channel: input.slackUserId,
    text: escapeSlackText(text),
    blocks: JSON.stringify([
      { type: "rich_text", elements },
      ...(button ? [slackButtonBlock(button)] : []),
    ]),
    unfurl_links: "false",
    unfurl_media: "false",
  });
  return isErr(sent) ? sent : ok(undefined);
}
