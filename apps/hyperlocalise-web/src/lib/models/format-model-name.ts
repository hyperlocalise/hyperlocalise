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

const NAME_WORDS: Record<string, string> = {
  gpt: "GPT",
  claude: "Claude",
  gemini: "Gemini",
  opus: "Opus",
  sonnet: "Sonnet",
  haiku: "Haiku",
  flash: "Flash",
  lite: "Lite",
  pro: "Pro",
  mini: "Mini",
  nano: "Nano",
  preview: "Preview",
  luna: "Luna",
  astra: "Astra",
  sol: "Sol",
  terra: "Terra",
  neon: "Neon",
  carbon: "Carbon",
  argon: "Argon",
  hydrogen: "Hydrogen",
  lara: "Lara",
};

/** Products whose id says more than their name does. */
const PRODUCT_NAMES: Record<string, string> = {
  "lara-think-low": "Lara Think",
  deepl: "DeepL",
  "google-translate": "Google Translate",
};

/**
 * Turn a gateway or provider slug into a name a non-technical reader can scan.
 * Product names stay in English.
 */
export function formatModelName(modelId: string): string {
  const slug = modelId.split("/").pop() ?? modelId;
  const product = PRODUCT_NAMES[slug];
  if (product) return product;
  const fast = slug.endsWith("-fast");
  const base = fast ? slug.slice(0, -"-fast".length) : slug;
  const tokens = base.split("-");
  const parts: string[] = [];

  let index = 0;
  while (index < tokens.length) {
    const token = tokens[index] ?? "";
    const next = tokens[index + 1];

    if (/^\d+$/.test(token) && next && /^\d+$/.test(next)) {
      parts.push(`${token}.${next}`);
      index += 2;
      continue;
    }

    if (token === "gpt" && next && /^\d/.test(next)) {
      parts.push(`GPT-${next}`);
      index += 2;
      continue;
    }

    parts.push(NAME_WORDS[token] ?? token);
    index += 1;
  }

  if (fast) {
    parts.push("Fast");
  }

  return parts.join(" ");
}
