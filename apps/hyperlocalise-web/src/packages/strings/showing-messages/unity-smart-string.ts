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

const ARGUMENT_NAME = /^[\p{L}_0-9][\p{L}_0-9.\-[\]?]*$/u;
const CHOICE_FORMATTER =
  /^(?:plural|p|choose|c|conditional|cond|list|l|ismatch|isnull)(?:\([^()]*\))?:/;

function closingBrace(message: string, open: number) {
  let depth = 0;
  for (let index = open; index < message.length; index += 1) {
    const character = message[index];
    if (character === "\\") {
      index += 1;
    } else if (character === "{") {
      depth += 1;
    } else if (character === "}") {
      depth -= 1;
      if (depth === 0) {
        return index;
      }
    }
  }
  return -1;
}

/**
 * The arguments of a Unity Smart String, such as `{name}` in
 * `{name} has {price:N2}`, or null when the message is not one. The parts with forms, such as
 * `{0:plural:{} item in {bag}|{} items in {bag}}`, are left out, because their text is translated.
 * `formNames` are the names they use (`0` and `bag`): how often a translation writes those depends
 * on how many forms its language needs.
 */
export function unitySmartStringArguments(message: string) {
  const found: { name: string; start: number; end: number }[] = [];
  const formNames = new Set<string>();
  let hasFormat = false;
  for (let index = 0; index < message.length; index += 1) {
    const character = message[index];
    if (character === "\\") {
      index += 1;
      continue;
    }
    if (character === "}") {
      return null;
    }
    if (character !== "{") {
      continue;
    }
    const close = closingBrace(message, index);
    if (close < 0) {
      return null;
    }
    const body = message.slice(index + 1, close);
    const colon = body.indexOf(":");
    const name = (colon < 0 ? body : body.slice(0, colon)).replace(/,\s*-?\d+\s*$/, "").trim();
    if (!ARGUMENT_NAME.test(name)) {
      return null;
    }
    const format = colon < 0 ? "" : body.slice(colon + 1);
    if (colon >= 0) {
      if (!format || format.startsWith(" ")) {
        return null;
      }
      hasFormat = true;
    }
    if (CHOICE_FORMATTER.test(format) || format.includes("|")) {
      formNames.add(name);
      for (const nested of format.matchAll(/\{([\p{L}_0-9][\p{L}_0-9.\-[\]?]*)/gu)) {
        formNames.add(nested[1]!);
      }
    } else {
      found.push({ name, start: index, end: close + 1 });
    }
    index = close;
  }
  return hasFormat ? { arguments: found, formNames } : null;
}
