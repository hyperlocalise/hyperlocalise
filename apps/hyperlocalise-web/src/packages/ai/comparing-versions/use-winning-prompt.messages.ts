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
import { defineMessages } from "react-intl";

export const useWinningPromptMessages = defineMessages({
  addsInstructions: {
    defaultMessage: "The project's style guide gets the new instructions, for {language} only.",
    id: "vcGuzxZCt4",
    description:
      "Next to the button that uses the winning prompt. It adds the instructions of the prompt to the style guide of the project. language is a language name, such as German",
  },
  turnsExamplesOn: {
    defaultMessage:
      "In all languages, AI gets up to {count, plural, one {# similar approved translation} other {# similar approved translations}} with each string.",
    id: "EPO3uKkBIb",
    description:
      "Next to the button that uses the winning prompt. Using it turns on examples for the whole project",
  },
  turnsExamplesOff: {
    defaultMessage: "In all languages, AI no longer gets similar approved translations.",
    id: "TdN8m6+seB",
    description:
      "Next to the button that uses the winning prompt. Using it turns off examples for the whole project",
  },
  use: {
    defaultMessage: "Use this prompt",
    id: "i/yKgQ1dup",
    description: "Button that makes the winning prompt the one that translates files of a project",
  },
  inUse: {
    defaultMessage: "New file translations use this prompt.",
    id: "+zs+4fI2uv",
    description: "The winning prompt is the one that translates files of a project",
  },
  ownPrompt: {
    defaultMessage:
      "This version replaces our prompt, which file translation can't do. Try its rules as instructions instead.",
    id: "wB1hDByQBc",
    description: "Why the winning prompt can't be used to translate files",
  },
  openSettings: {
    defaultMessage: "Open project settings",
    id: "/WiKwAYJOb",
    description: "Button that leads to the settings of the project",
  },
  failed: {
    defaultMessage: "Couldn't change the project",
    id: "OTAF7PgOJv",
    description: "Shown when the winning prompt couldn't be saved for a project",
  },
});
