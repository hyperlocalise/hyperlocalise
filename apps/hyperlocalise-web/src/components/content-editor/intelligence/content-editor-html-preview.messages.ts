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

export const contentEditorHtmlPreviewMessages = defineMessages({
  screenLabel: {
    defaultMessage: "Screen",
    id: "LhMK3vf4rL",
    description:
      "Label of the picker in the Content Editor Visual Context section that switches between the screens (such as Storybook stories) that show the string",
  },
  viewportLabel: {
    defaultMessage: "Viewport",
    id: "aX++zMyxoW",
    description:
      "Label of the buttons in the Content Editor Visual Context section that switch between the screen sizes a page was captured at",
  },
  textLabel: {
    defaultMessage: "Text",
    id: "2pChw9zrPN",
    description:
      "Label of the buttons in the Content Editor Visual Context preview that switch the page between the translation and the source text",
  },
  showTranslation: {
    defaultMessage: "Translation",
    id: "lu2IhojLIm",
    description:
      "Button in the Content Editor Visual Context preview that shows the translation, including unsaved edits, in the page",
  },
  showSource: {
    defaultMessage: "Source",
    id: "sVeQTQGDSx",
    description:
      "Button in the Content Editor Visual Context preview that shows the source text in the page, to compare with the translation",
  },
  heading: {
    defaultMessage: "{title} · {viewport}",
    id: "aZWb7kVWRU",
    description:
      "Caption above the rendered page preview in the Content Editor: the screen's name (such as a Storybook story) and the screen size it was captured at, such as 1280×720",
  },
  places: {
    defaultMessage: "{count, plural, one {Shown in # place} other {Shown in # places}}",
    id: "n3o+1lrah7",
    description:
      "Note under the rendered page preview in the Content Editor: how many places on the page show the string being edited, which are highlighted",
  },
  frameTitle: {
    defaultMessage: "Preview of {title} at {viewport}",
    id: "edgCkoRg9e",
    description:
      "Accessible title of the frame that shows a captured page with the draft translation in the Content Editor",
  },
  loading: {
    defaultMessage: "Loading preview…",
    id: "AZOM8ek/26",
    description:
      "Shown while the Content Editor loads a captured page to preview the translation in",
  },
  loadFailed: {
    defaultMessage: "The preview didn't load. You can still edit and approve this string.",
    id: "jzOln240tJ",
    description:
      "Shown in the Content Editor Visual Context section when a captured page could not be downloaded or opened",
  },
  retry: {
    defaultMessage: "Try again",
    id: "E1EnQXIoNU",
    description:
      "Button that loads a captured page preview again after it failed in the Content Editor",
  },
  missingNode: {
    defaultMessage:
      "This page no longer shows this string, so the preview can't update as you type.",
    id: "GQpwZHiCuU",
    description:
      "Shown in the Content Editor Visual Context section when the captured page lacks the element mapped to the string being edited",
  },
  unsupportedRichText: {
    defaultMessage:
      "This string is split across formatted text on the page, so the preview can't update as you type.",
    id: "5DCWm0jZsH",
    description:
      "Shown in the Content Editor Visual Context section when the string's element on the captured page holds several runs of formatted text the preview cannot rewrite",
  },
  showingScreenshot: {
    defaultMessage: "Showing the captured screenshot instead.",
    id: "L6Q9hycRCV",
    description:
      "Follows a note in the Content Editor Visual Context section that the live preview cannot be shown, when the capture's screenshot is shown in its place",
  },
  screenshotAlt: {
    defaultMessage: "Captured screenshot of {title}",
    id: "yzCk9DUX60",
    description:
      "Alt text of the screenshot shown in the Content Editor when a captured page cannot be previewed live",
  },
  layoutChecking: {
    defaultMessage: "Checking if the translation fits…",
    id: "GPMd0L+cOX",
    description:
      "Shown briefly under the rendered page preview in the Content Editor after each edit, until the layout check finishes",
  },
  layoutClipped: {
    defaultMessage:
      "{count, plural, one {The translation is cut off in # place in {title} at {viewport}. The source text fits there.} other {The translation is cut off in # places in {title} at {viewport}. The source text fits there.}}",
    id: "VApPCS27gK",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when part of the translation is hidden",
  },
  layoutEllipsis: {
    defaultMessage:
      "{count, plural, one {The translation is shortened with an ellipsis in # place in {title} at {viewport}. The source text fits there.} other {The translation is shortened with an ellipsis in # places in {title} at {viewport}. The source text fits there.}}",
    id: "JFG7a4LegI",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when the page ends the translation with an ellipsis (…)",
  },
  layoutOverflow: {
    defaultMessage:
      "{count, plural, one {The translation runs outside its box in # place in {title} at {viewport}. The source text fits there.} other {The translation runs outside its box in # places in {title} at {viewport}. The source text fits there.}}",
    id: "OsPBJYv3Ge",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when the translation is visible but sticks out of its button, card or screen",
  },
  layoutExisting: {
    defaultMessage:
      "{count, plural, one {The translation doesn't fit in # place in {title} at {viewport}, but neither does the source text.} other {The translation doesn't fit in # places in {title} at {viewport}, but neither does the source text.}}",
    id: "Jj3ayNGzYe",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when the page's layout is too small for the source text as well",
  },
  layoutUnknownFonts: {
    defaultMessage:
      "{count, plural, one {Can't tell if the translation fits in # place in {title} at {viewport}, because the page's font isn't available.} other {Can't tell if the translation fits in # places in {title} at {viewport}, because the page's font isn't available.}}",
    id: "/1/5GI8Aqk",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when a missing font makes the measurement unreliable",
  },
  layoutUnknownGeometry: {
    defaultMessage:
      "{count, plural, one {Can't tell if the translation fits in # place in {title} at {viewport}, because the text there is hidden or can't be measured.} other {Can't tell if the translation fits in # places in {title} at {viewport}, because the text there is hidden or can't be measured.}}",
    id: "tJijZMnoko",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when the text's position on the page cannot be measured",
  },
  layoutFits: {
    defaultMessage:
      "{count, plural, one {The translation fits in # place in {title} at {viewport}.} other {The translation fits in # places in {title} at {viewport}.}}",
    id: "265kEQTnXh",
    description:
      "Result of the layout check under the rendered page preview in the Content Editor. {title} is the screen's name (such as a Storybook story), {viewport} the screen size it was captured at, such as 375×667, and # how many places on the page this applies to. Shown when the translation fits everywhere on the page",
  },
});
