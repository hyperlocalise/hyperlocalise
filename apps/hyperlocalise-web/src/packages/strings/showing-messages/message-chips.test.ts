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
import { describe, expect, it } from "vite-plus/test";

import {
  messageChips,
  splitMessage,
  unmatchedChips,
  type MessageChipOptions,
} from "./message-chips";

const HIDDEN = "\u001eHLHTPH_AAAAAAAAAAAA_1\u001f";

function drawn(message: string, options?: MessageChipOptions) {
  return messageChips(message, options).chips.map((chip) => `${chip.kind} ${chip.label}`);
}

function unmatched(message: string, other: string) {
  return [...unmatchedChips(messageChips(message), messageChips(other))].map((chip) => chip.label);
}

describe("messageChips", () => {
  it("draws a tag as an opening and a closing chip around its content", () => {
    expect(drawn("Hi {name}, <b>{count}</b> files are ready")).toEqual([
      "variable {name}",
      "tag <b>",
      "variable {count}",
      "tag </b>",
    ]);
  });

  it("draws a plural block as one chip", () => {
    const plural = "{count, plural, one {# file for {name}} other {# files for {name}}}";
    expect(drawn(`You have ${plural} here`)).toEqual([`form ${plural}`]);
  });

  it("finds tags with attributes and tags without content", () => {
    expect(drawn('See <a href="/guide">our guide</a><br/>now')).toEqual([
      'tag <a href="/guide">',
      "tag </a>",
      "tag <br/>",
    ]);
  });

  it("still finds chips when a tag is broken", () => {
    expect(drawn("Hallo {name}, {count}</b> Dateien")).toEqual([
      "variable {name}",
      "variable {count}",
      "tag </b>",
    ]);
  });

  it("shows hidden formatting by its short name", () => {
    expect(drawn(`Read ${HIDDEN} now`)).toEqual(["tag HT#1"]);
  });

  it("uses the file's own placeholder patterns", () => {
    expect(drawn("Hello %name%", { placeholderPatterns: ["%\\w+%"] })).toEqual(["variable %name%"]);
  });

  it("leaves ordinary text alone", () => {
    expect(drawn("If a < b and c > d, email <john@example.com>")).toEqual([]);
  });

  it("splits a message without losing text", () => {
    const { text, chips } = messageChips("Hi {name}, <b>ok</b>.");
    expect(splitMessage(text, chips).map((piece) => piece.text)).toEqual([
      "Hi ",
      "{name}",
      ", ",
      "<b>",
      "ok",
      "</b>",
      ".",
    ]);
  });
});

describe("unmatchedChips", () => {
  it("names only the half of a tag that is missing", () => {
    expect(unmatched("Hi {name}, <b>{count}</b>", "Hallo {name}, {count}</b>")).toEqual(["<b>"]);
  });

  it("names what the source doesn't have", () => {
    expect(unmatched("Öffne {datei}", "Open {file}")).toEqual(["{datei}"]);
  });

  it("names the second of two when the other side has one", () => {
    const [first, second] = messageChips("{name} and {name}").chips;
    const result = unmatchedChips(messageChips("{name} and {name}"), messageChips("{name}"));
    expect([...result].map((chip) => chip.start)).toEqual([second!.start]);
    expect(first!.start).toBe(0);
  });

  it("finds a placeholder inside the forms of a plural block", () => {
    expect(
      unmatched("Hi {name}", "{count, plural, one {{name}, a file} other {{name}, files}}"),
    ).toEqual([]);
  });

  it("doesn't compare hidden formatting with tags as they are written", () => {
    expect(unmatched(`Read ${HIDDEN} now`, "Jetzt <b>lesen</b>")).toEqual([]);
    expect(unmatched("Jetzt <b>lesen</b>", `Read ${HIDDEN} now`)).toEqual([]);
    expect(unmatched(`Read ${HIDDEN} now`, "Jetzt lesen")).toEqual(["HT#1"]);
  });
});
