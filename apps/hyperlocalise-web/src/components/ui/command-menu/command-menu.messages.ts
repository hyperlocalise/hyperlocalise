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

export const commandMenuMessages = defineMessages({
  title: {
    defaultMessage: "Command menu",
    id: "B6sVzUcs6H",
    description: "Accessible name of the menu that searches the app and runs commands",
  },
  placeholder: {
    defaultMessage: "Search or run a command…",
    id: "ojPUj7/ygs",
    description: "Placeholder in the command menu's search field",
  },
  trigger: {
    defaultMessage: "Search",
    id: "2ifm+Av2nW",
    description: "Button in the app header that opens the command menu",
  },
  recent: {
    defaultMessage: "Recent",
    id: "7dbo9hAgc4",
    description: "Heading above the commands a person ran most recently in the command menu",
  },
  back: {
    defaultMessage: "Back",
    id: "D2VA26xqRy",
    description: "Button that returns to the previous page of the command menu",
  },
  empty: {
    defaultMessage: "No results for “{query}”",
    id: "PFfQEwTvKB",
    description: "Shown in the command menu when nothing matches the typed text",
  },
  emptyPage: {
    defaultMessage: "Nothing here yet",
    id: "d7vcj9GDBh",
    description: "Shown in the command menu when a page has no commands and nothing is typed",
  },
  searching: {
    defaultMessage: "Searching…",
    id: "M8VHO1ugl0",
    description: "Shown in the command menu while results load",
  },
  searchError: {
    defaultMessage: "Couldn't load some results.",
    id: "F87vCH6dl3",
    description: "Shown at the bottom of the command menu when a search request failed",
  },
  retry: {
    defaultMessage: "Try again",
    id: "52XRMEnVAQ",
    description: "Button in the command menu that loads failed search results again",
  },
  resultCount: {
    defaultMessage: "{count, plural, one {# result} other {# results}}",
    id: "AwmJl4mVSg",
    description: "Read by screen readers after typing in the command menu",
  },
  pending: {
    defaultMessage: "Working…",
    id: "+aNTNPugr8",
    description: "Read by screen readers while a command in the command menu is still running",
  },
  failed: {
    defaultMessage: "Didn’t work. Try again.",
    id: "RVjC17Q6r5",
    description: "Shown on a command in the command menu after it failed",
  },
  current: {
    defaultMessage: "Current",
    id: "gSM29VV0/j",
    description:
      "Read by screen readers on the command that is the current choice, such as a theme",
  },
  actionOpen: {
    defaultMessage: "Open",
    id: "9D4hv4MGOD",
    description: "Hint beside the Enter key when the highlighted command goes to a page",
  },
  actionOpenInNewTab: {
    defaultMessage: "New tab",
    id: "HQOXyh7cFb",
    description:
      "Hint beside the Command or Control and Enter keys, which open the highlighted page in a new browser tab",
  },
  keyMove: {
    defaultMessage: "Move",
    id: "duaq03VWVC",
    description: "Hint beside the arrow keys, which move through the command menu's list",
  },
  keyClear: {
    defaultMessage: "Clear",
    id: "AQu5s7l84r",
    description: "Hint beside the Escape key when it empties the command menu's search field",
  },
  keyClose: {
    defaultMessage: "Close",
    id: "m8CApQGais",
    description: "Hint beside the Escape key when it closes the command menu",
  },
  actionRun: {
    defaultMessage: "Run",
    id: "btVLWoWvEe",
    description: "Hint beside the Enter key when the highlighted command does something",
  },
  actionShowMore: {
    defaultMessage: "Show options",
    id: "cwKD98reuk",
    description: "Hint beside the Enter key when the highlighted command opens more choices",
  },
});
