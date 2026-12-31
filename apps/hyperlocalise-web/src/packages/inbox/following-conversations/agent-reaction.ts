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
import type { UIMessage } from "ai";
import type { IntlShape } from "react-intl";

import type { Reaction } from "@/components/ui/message-reaction";
import { AGENT_REACTION_TOOL_NAME, agentReactionEmoji } from "@/lib/agent-contracts/agent-reaction";
import { formatLocaleDisplayName } from "@/lib/i18n/locale-display-names.messages";
import { getToolName, type ToolPart } from "@/packages/ai/chatting-with-ai/tool-activity";

import { agentReactionMessages as messages } from "./agent-reaction.messages";

type Parts = UIMessage["parts"];

const TRANSLATION_TOOL_NAMES = new Set(["createTranslationJob", "translate_string"]);
const SEEN = "👀";

function isToolPart(part: Parts[number]): part is ToolPart {
  return part.type === "dynamic-tool" || part.type.startsWith("tool-");
}

export function isReactionToolPart(part: ToolPart) {
  return getToolName(part) === AGENT_REACTION_TOOL_NAME;
}

/** The languages a translation tool really took on: none when the call failed. */
function startedLocales(part: ToolPart): string[] {
  if (!TRANSLATION_TOOL_NAMES.has(getToolName(part)) || part.state !== "output-available") {
    return [];
  }
  const input = part.input as { targetLocales?: unknown } | null | undefined;
  const output = part.output as { success?: unknown; failures?: unknown } | null | undefined;
  if (!Array.isArray(input?.targetLocales) || output?.success === false) return [];
  const failed = Array.isArray(output?.failures)
    ? output.failures.map((failure: { locale?: unknown } | null) => failure?.locale)
    : [];
  return input.targetLocales.filter(
    (locale): locale is string => typeof locale === "string" && !failed.includes(locale),
  );
}

/**
 * The mark a reply puts on the message it answers. The app decides on the flags and the eyes from
 * what happened. Only the emoji of the `react` tool is the agent's own choice.
 */
export function agentReaction(
  replyParts: Parts | null | undefined,
  { isAnswering }: { isAnswering: boolean },
): Reaction | null {
  if (!replyParts?.length) return null;
  const toolParts = replyParts.filter(isToolPart);

  const locales = [...new Set(toolParts.flatMap(startedLocales))];
  if (locales.length > 0) return { locales };

  const chosen = toolParts.findLast(isReactionToolPart);
  const emoji = chosen ? agentReactionEmoji(chosen.input) : null;
  if (emoji) return { emoji };

  const hasText = replyParts.some((part) => part.type === "text" && part.text.trim());
  return isAnswering && !hasText ? { emoji: SEEN } : null;
}

/** The emoji says it all, so the reply has no row of its own. */
export function isReactionOnly(parts: Parts | null | undefined) {
  if (!parts?.some((part) => isToolPart(part) && isReactionToolPart(part))) return false;
  return parts.every(
    (part) =>
      part.type === "step-start" ||
      part.type === "reasoning" ||
      part.type === "data-status" ||
      (part.type === "text" && !part.text.trim()) ||
      (isToolPart(part) && isReactionToolPart(part) && agentReactionEmoji(part.input) !== null),
  );
}

export function agentReactionLabel(reaction: Reaction | null, intl: IntlShape) {
  if (!reaction) return "";
  if ("locales" in reaction) {
    return intl.formatMessage(messages.tookOn, {
      languages: intl.formatList(
        reaction.locales.map((locale) => formatLocaleDisplayName(intl, locale)),
      ),
    });
  }
  switch (reaction.emoji) {
    case "❤️":
      return intl.formatMessage(messages.heart);
    case "🎉":
      return intl.formatMessage(messages.party);
    default:
      return intl.formatMessage(messages.seen);
  }
}
