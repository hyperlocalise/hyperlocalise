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

export const hereTooMessages = defineMessages({
  here: {
    defaultMessage: "{names} {count, plural, one {is} other {are}} here too",
    id: "WjA+n96kGW",
    description:
      "Beside the avatars of other people who have the same page open. {names} is a list of people",
  },
  editing: {
    defaultMessage: "{names} {count, plural, one {is} other {are}} writing here",
    id: "A2v/Dsg+CP",
    description:
      "Beside the avatars of other people who are changing the text of the same page. {names} is a list of people",
  },
  several: {
    defaultMessage: "{count, plural, one {# person is} other {# people are}} here too",
    id: "Y5Lf162gJ9",
    description:
      "Beside the avatars of other people who have the same page open, when they are many",
  },
  someone: {
    defaultMessage: "Someone",
    id: "oLqG+v6vLT",
    description:
      "Stands in for the name of a person who has the same page open and has no name set",
  },
});
