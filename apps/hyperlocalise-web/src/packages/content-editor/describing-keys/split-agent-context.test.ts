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

import { splitAgentContext } from "./split-agent-context";

describe("splitAgentContext", () => {
  it("reads the three parts, with a list as the guidance", () => {
    expect(
      splitAgentContext(
        [
          "**What it is:** The main button.",
          "",
          "**Where/how it shows:** In the footer.",
          "Beside the total.",
          "",
          "**Translation guidance:**",
          "- Use a verb.",
          "- Keep it short.",
        ].join("\n"),
      ),
    ).toEqual({
      what: "The main button.",
      where: "In the footer.\nBeside the total.",
      guidance: "- Use a verb.\n- Keep it short.",
    });
  });

  it.each([
    ["a colon outside the bold", "**Translation guidance**: Use a verb."],
    ["a heading", "### Translation guidance\n\nUse a verb."],
    ["no bold", "Translation guidance: Use a verb."],
    ["Windows line ends", "**Translation guidance:**\r\nUse a verb."],
  ])("reads a label with %s", (_name, text) => {
    expect(splitAgentContext(text)).toEqual({ guidance: "Use a verb." });
  });

  it("keeps an unknown label in the part it is under", () => {
    expect(
      splitAgentContext("**Translation guidance:** Use a verb.\n\n**Sources:** app.tsx:4"),
    ).toEqual({ guidance: "Use a verb.\n\n**Sources:** app.tsx:4" });
  });

  it.each([
    ["nothing", undefined],
    ["an empty answer", null],
    ["free text", "No evidence was found in the repository."],
    ["an answer without guidance", "**What it is:** The main button."],
    ["guidance with nothing in it", "**What it is:** A button.\n**Translation guidance:**"],
    ["text before the first label", "Two matches.\n\n**Translation guidance:** Use a verb."],
    [
      "several strings",
      "**Translation guidance:** Use a verb.\n\n**Translation guidance:** Use a noun.",
    ],
    ["a sentence that starts like a label", "Translation guidance is not in the repository."],
  ])("leaves %s whole", (_name, text) => {
    expect(splitAgentContext(text)).toBeNull();
  });
});
