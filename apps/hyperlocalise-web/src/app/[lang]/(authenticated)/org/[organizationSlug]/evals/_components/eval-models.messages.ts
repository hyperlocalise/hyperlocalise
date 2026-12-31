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

export const evalModelsMessages = defineMessages({
  included: {
    defaultMessage: "Included in file translation",
    id: "zYkONoq/tq",
    description: "Group of AI models that file translation can use without a key of one's own",
  },
  engines: {
    defaultMessage: "Translation engines",
    id: "tYyuZiQ1lD",
    description:
      "Group of machine translation engines, such as Lara and DeepL, in a list of models",
  },
  enginesNote: {
    defaultMessage: "These get the text alone, without your prompt, glossary or examples.",
    id: "8oJnE48/nv",
    description: "Under a group of machine translation engines, such as Lara and DeepL",
  },
  needsKey: {
    defaultMessage:
      "You can try these here. To translate files with them, add your own {company} key.",
    id: "ZMecf+yaQO",
    description: "Under a group of AI models in an eval. company is a product name, such as OpenAI",
  },
  usesKey: {
    defaultMessage: "File translation runs these on your own {company} key.",
    id: "TiNpWjxXdU",
    description: "Under a group of AI models in an eval. company is a product name, such as OpenAI",
  },
});
