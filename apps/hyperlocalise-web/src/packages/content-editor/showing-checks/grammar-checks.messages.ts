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

export const contentEditorGrammarCheckMessages = defineMessages({
  limitReached: {
    defaultMessage: "AI credit has run out. The grammar of this translation was not checked.",
    id: "lErlCKCucA",
    description: "Editor QA warning when the AI grammar check has no AI credit left",
  },
});
