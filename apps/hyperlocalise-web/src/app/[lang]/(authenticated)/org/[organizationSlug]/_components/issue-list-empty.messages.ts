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

export const issueListEmptyMessages = defineMessages({
  title: {
    defaultMessage: "No open queries",
    id: "0NLf06q0+g",
    description: "Empty queries list title when nothing is open and no filter is on",
  },
  description: {
    defaultMessage: "Questions about a translation show up here, so your team can answer them.",
    id: "hgZuLMOesO",
    description: "Empty queries list description when nothing is open and no filter is on",
  },
  noMatches: {
    defaultMessage: "No queries match this view.",
    id: "aLSK55Ff4C",
    description: "Empty queries list text when a view, search or filter hides everything",
  },
});
