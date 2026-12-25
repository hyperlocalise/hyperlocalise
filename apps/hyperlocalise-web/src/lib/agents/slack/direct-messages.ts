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

/** One update in a message: what happened, where it leads, and the words someone wrote. */
export type SlackUpdate = { text: string; url?: string; quote?: string | null };

/** For the notification of the operating system, where `&`, `<` and `>` start a link or a mention. */
function escapeSlackText(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

/**
 * Sends one direct message from the app. The updates go as rich text, in which the names and words
 * of other people stay plain: they can't mention anyone or change the format.
 */
export async function sendSlackDirectMessage(input: {
  botToken: string;
  slackUserId: string;
  updates: readonly SlackUpdate[];
}): Promise<Result<void, SlackCallError>> {
  const elements = input.updates.flatMap(({ text, url, quote }) => [
    {
      type: "rich_text_section",
      elements: [url ? { type: "link", url, text } : { type: "text", text }],
    },
    ...(quote ? [{ type: "rich_text_quote", elements: [{ type: "text", text: quote }] }] : []),
  ]);
  const sent = await callSlack(input.botToken, "chat.postMessage", {
    channel: input.slackUserId,
    text: escapeSlackText(input.updates.map(({ text }) => text).join("\n")),
    blocks: JSON.stringify([{ type: "rich_text", elements }]),
    unfurl_links: "false",
    unfurl_media: "false",
  });
  return isErr(sent) ? sent : ok(undefined);
}
