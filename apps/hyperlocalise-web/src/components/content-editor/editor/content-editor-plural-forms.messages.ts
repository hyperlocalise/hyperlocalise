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

export const contentEditorPluralFormsMessages = defineMessages({
  viewLabel: {
    defaultMessage: "Plural editor view",
    id: "J/ZFcmaWz5",
    description: "Accessible name of the switch between per-form fields and raw ICU text",
  },
  formsView: {
    defaultMessage: "Forms",
    id: "8QPvX5+E/8",
    description: "Switch option that edits a plural one form at a time",
  },
  rawView: {
    defaultMessage: "ICU",
    id: "V3VGUXXYZd",
    description: "Switch option that edits the plural as raw ICU text",
  },
  rawOnlyHint: {
    defaultMessage: "This text isn’t one {arg} plural any more, so it stays in the ICU view.",
    id: "nNwGdvsVl2",
    description:
      "Shown under the raw ICU editor when its text can't be split into plural form fields",
  },
  exactMatch: {
    defaultMessage: "Exactly {number}",
    id: "1s6VySx4J4",
    description: "Label beside an exact-match plural form such as =0",
  },
  usedFor: {
    defaultMessage: "{numbers}, …",
    id: "TC8Yps3AxF",
    description: "Example numbers a plural form is used for, such as '2, 3, 4, …'",
  },
  sourceFromOther: {
    defaultMessage: "English has no {form} form, so this is its other form",
    id: "la6vu+9d4D",
    description:
      "Note on a plural form the source language lacks; the source text shown is its 'other' form",
  },
  fieldLabel: {
    defaultMessage: "Translation for the {form} form",
    id: "EU0DL5S8Fl",
    description: "Accessible label of one plural form's translation field",
  },
  fieldPlaceholder: {
    defaultMessage: "Translate the {form} form",
    id: "ImydAca9w1",
    description: "Placeholder of an empty plural form field",
  },
  findingEmpty: {
    defaultMessage: "Missing plural form",
    id: "A4PPsWLq44",
    description: "Finding on a plural form left empty",
  },
  findingMissingToken: {
    defaultMessage: "Missing {token}",
    id: "i2JGc/U1Fr",
    description: "Finding on a plural form that lost a placeholder or tag from its source",
  },
  findingSyntax: {
    defaultMessage: "Unbalanced braces",
    id: "3ByH2qmo+l",
    description: "Finding on a plural form whose braces don't pair up",
  },
  findingMissingPound: {
    defaultMessage: "No #, so the number won’t show",
    id: "WxWVXs/PoZ",
    description: "Warning on a plural form that dropped the # number placeholder",
  },
  formsFilled: {
    defaultMessage: "{filled} of {total, plural, one {# form} other {# forms}}",
    id: "PYOMv7XPpc",
    description: "How many plural forms have a translation",
  },
  formFinding: {
    defaultMessage: "{form}: {finding}",
    id: "g1U487fra7",
    description:
      "One finding in the condensed list under a grid row, prefixed with its plural form",
  },
  suggestionFillsSomeForms: {
    defaultMessage: "Fills {filled} only. Using it keeps the text already in {missing}.",
    id: "Img3CIYXY/",
    description:
      "Under a translation memory match or AI suggestion for a plural that lacks some forms the target language needs. {filled} and {missing} are lists of plural form names such as 'one, other' and 'few, many'",
  },
  suggestionForForm: {
    defaultMessage: "Suggestions for the {form} form",
    id: "7BelQ+Mztr",
    description:
      "Heading above the translation memory match and AI suggestion in a row that edits an Android plural one form at a time",
  },
});
