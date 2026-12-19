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
});
