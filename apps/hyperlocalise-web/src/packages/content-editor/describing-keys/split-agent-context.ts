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
/** What an agent wrote about a string, split so the advice can be shown first. */
export type AgentContextAnswer = {
  /** How to translate the string, as Markdown. */
  guidance: string;
  what?: string;
  where?: string;
};

// The labels that agent/skills/find-context.md asks for.
const LABELS: Record<string, keyof AgentContextAnswer> = {
  "what it is": "what",
  "where/how it shows": "where",
  "where and how it shows": "where",
  "where it shows": "where",
  "how it shows": "where",
  "translation guidance": "guidance",
};

const LABEL_LINE = new RegExp(
  `^\\s*(?:#{1,6}\\s+)?(?:[-*]\\s+)?(?:\\*\\*|__)?(${Object.keys(LABELS).join("|")})(\\s*:|(?:\\*\\*|__)|$)(?:\\*\\*|__)?\\s*:?\\s*(.*)$`,
  "i",
);

function readLabel(line: string) {
  // A sentence can start with the same words, so the label must end in a colon, bold or the line.
  const [, name = "", , rest = ""] = LABEL_LINE.exec(line.trimEnd()) ?? [];
  const part = LABELS[name.toLowerCase()];
  return part ? { part, rest } : null;
}

/**
 * Splits an answer into its labelled parts. Null when it is not one string's answer with advice
 * in it: then the whole text is shown as it came, so nothing is ever left out.
 */
export function splitAgentContext(
  agentContext: string | null | undefined,
): AgentContextAnswer | null {
  const parts = new Map<keyof AgentContextAnswer, string[]>();
  let current: string[] | undefined;

  for (const line of agentContext?.trim().split(/\r?\n/) ?? []) {
    const label = readLabel(line);
    if (label) {
      if (parts.has(label.part)) {
        return null;
      }
      current = [label.rest];
      parts.set(label.part, current);
    } else if (current) {
      current.push(line);
    } else {
      return null;
    }
  }

  const read = (part: keyof AgentContextAnswer) => parts.get(part)?.join("\n").trim() || undefined;
  const guidance = read("guidance");
  return guidance ? { guidance, what: read("what"), where: read("where") } : null;
}
