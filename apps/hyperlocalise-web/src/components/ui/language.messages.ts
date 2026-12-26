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

export const languageMessages = defineMessages({
  more: {
    id: "G90tpI3WNz",
    defaultMessage: "{count, plural, one {and # more language} other {and # more languages}}",
    description: "Read by screen readers after the first few languages in a list that is cut short",
  },
  moreShort: {
    id: "e93EQQY4pn",
    defaultMessage: "+{count}",
    description: "How many more languages a list has than it shows, such as +3",
  },
});
