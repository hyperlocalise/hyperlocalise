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

export const dictionaryVariantsPanelMessages = defineMessages({
  title: {
    defaultMessage: "Regional variants",
    id: "zRKrsrDFvx",
    description: "Heading of the setting that shares a locale's words with its regional variants",
  },
  help: {
    defaultMessage: "Words added to a variant apply only there.",
    id: "TUA65sLiTr",
    description: "Help under the Regional variants heading",
  },
  share: {
    defaultMessage: "Use {base} words for {variants}",
    id: "7qhSrit3lv",
    description:
      "Switch that makes a locale's words apply to its regional variants, such as “Use en-US words for en-GB and en-AU”",
  },
  shareWithoutVariants: {
    defaultMessage: "Use {base} words for its regional variants",
    id: "aco2AWkfhb",
    description:
      "Switch that makes a locale's words apply to its regional variants, when no project uses one yet",
  },
});
