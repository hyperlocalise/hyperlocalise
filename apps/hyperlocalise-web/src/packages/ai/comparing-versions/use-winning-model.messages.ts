"use client";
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

export const useWinningModelMessages = defineMessages({
  ready: {
    defaultMessage: "New file translations into this language can use {model}.",
    id: "EMIpOHpl22",
    description: "Next to the button that makes the winning AI model the one of a language",
  },
  use: {
    defaultMessage: "Use this model",
    id: "cqkT3dDJlX",
    description: "Button that makes the winning AI model the one that translates a language",
  },
  inUse: {
    defaultMessage: "New file translations into this language use {model}.",
    id: "cOGt7MU+AH",
    description: "The winning AI model is the one that translates a language",
  },
  needsKey: {
    defaultMessage:
      "To translate files into this language with {model}, add your own {company} key first.",
    id: "FKvxV5j3iA",
    description:
      "The winning AI model needs a key that the workspace doesn't have. company is a product name, such as OpenAI",
  },
  openSettings: {
    defaultMessage: "Open AI engine",
    id: "J9mungkfrg",
    description: "Button that leads to the page where people choose AI models",
  },
  addKey: {
    defaultMessage: "Add a key",
    id: "ayv/QUr5Su",
    description: "Button that leads to the page where people connect their own AI provider key",
  },
  failed: {
    defaultMessage: "Couldn't change the model",
    id: "8wb01zhtR6",
    description: "Shown when the winning AI model couldn't be saved for a language",
  },
});
