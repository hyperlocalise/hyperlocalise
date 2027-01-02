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
/**
 * The trial's English source texts, written for it by us: no customer text goes to Evaluate. They
 * mix interface text, messages with placeholders, help text and marketing, with the things
 * translations often get wrong: numbers, negation, short ambiguous labels and idioms.
 */
export const TRIAL_SOURCE_LOCALE = "en-US";

export const TRIAL_SOURCES: ReadonlyArray<{ id: string; text: string }> = [
  { id: "ui-01", text: "Save draft" },
  { id: "ui-02", text: "Open tasks" },
  { id: "ui-03", text: "Mark all strings as reviewed" },
  { id: "ui-04", text: "Leave workspace" },
  { id: "ui-05", text: "No matches found. Try a shorter search." },
  { id: "ui-06", text: "You can't delete the last admin." },
  { id: "ui-07", text: "Match case" },
  { id: "ui-08", text: "Due in less than an hour" },
  { id: "msg-01", text: "{name} assigned {count} strings to you." },
  { id: "msg-02", text: "{used} of {limit} words used this month" },
  {
    id: "msg-03",
    text: "Your trial ends on {date}. After that, translations stop, but nothing is deleted.",
  },
  {
    id: "msg-04",
    text: "We couldn't reach <b>{provider}</b>. Your changes are saved here and will be sent once it is back.",
  },
  {
    id: "msg-05",
    text: "This invite expired 3 days ago. Ask whoever invited you to send a new one.",
  },
  {
    id: "msg-06",
    text: "Only the source text changed. The 12 approved translations were kept, but should be checked again.",
  },
  { id: "msg-07", text: "Card ending in {last4} was declined. You have not been charged." },
  {
    id: "help-01",
    text: "A glossary keeps product names and technical terms the same in every language. Add a term once, and every translator and AI model that works on the project will see it.",
  },
  {
    id: "help-02",
    text: "Unless you turn on automatic approval, nothing goes live until a reviewer has approved it.",
  },
  {
    id: "help-03",
    text: "To roll back a release, open it and select Restore. This does not undo changes made to the strings since then.",
  },
  {
    id: "help-04",
    text: "Translation memory suggests earlier translations of similar text. A 100% match has the same source text; a 75% match differs by a few words and usually needs an edit.",
  },
  {
    id: "help-05",
    text: "Uploading a file with the same name replaces the old version. Strings that are missing from the new file are archived rather than deleted, so you can get them back for up to 30 days.",
  },
  {
    id: "help-06",
    text: "Guests can comment on a string but can't edit it. If you need a guest to translate, change their role to Translator first; this uses one of your paid seats.",
  },
  {
    id: "help-07",
    text: "If two people edit the same translation, the second one to save is asked to compare both versions before going on. Neither version is lost.",
  },
  {
    id: "help-08",
    text: "Keep placeholders such as {name} exactly as they are. You may move them within the sentence, but don't translate what is inside the braces.",
  },
  { id: "mkt-01", text: "Ship in every language on the same day." },
  {
    id: "mkt-02",
    text: "Your product speaks for itself. We make sure it does so in 40 languages.",
  },
  {
    id: "mkt-03",
    text: "Stop chasing spreadsheets. Strings go out when you push code and come back translated, reviewed and ready to merge.",
  },
  {
    id: "mkt-04",
    text: "Translators see the screen, not just the string, so “Book” never turns into a novel when you meant a table for two.",
  },
  {
    id: "mkt-05",
    text: "Start small: one project, two languages, no credit card. Grow when it pays off.",
  },
  {
    id: "mkt-06",
    text: "Last year our own release notes took nine days to translate. Now they take an afternoon, and most of that is coffee.",
  },
  {
    id: "mkt-07",
    text: "AI writes the first draft. People who know your market have the last word.",
  },
];
