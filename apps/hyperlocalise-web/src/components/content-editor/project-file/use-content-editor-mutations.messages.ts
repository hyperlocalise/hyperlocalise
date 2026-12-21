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

export const useContentEditorMutationsMessages = defineMessages({
  missingSegmentSourceFile: {
    defaultMessage: "Cannot save because the segment source file is missing.",
    id: "rPDum93Cv6",
    description: "Error when a CAT mutation cannot resolve the segment source path",
  },
  translationChangedSinceLoaded: {
    defaultMessage:
      "Someone changed this translation after you opened it. Check the new text, then save or approve again.",
    id: "2qOkWHEiEi",
    description:
      "Error when a save or approval is refused because another person changed the translation since the editor loaded it; the editor then shows their text",
  },
  sessionExpired: {
    defaultMessage:
      "Your session has ended, so this wasn't saved. Your text is still here: sign in again, then save.",
    id: "I4xWDiLVmB",
    description:
      "Error shown when a save fails because the person's sign-in session ended; the typed text stays in the editor",
  },
  signInAgain: {
    defaultMessage: "Sign in",
    id: "AmQxZ/id0S",
    description:
      "Button on the session-ended message that opens the sign-in page in a new tab, keeping the editor and its unsaved text open",
  },
  failedToSaveTranslation: {
    defaultMessage: "Failed to save translation",
    id: "Shd5zCFQ4K",
    description: "Fallback error when saving a CAT translation fails",
  },
  failedToPostComment: {
    defaultMessage: "Failed to post comment",
    id: "HznKjevFZV",
    description: "Fallback error when posting a CAT comment fails",
  },
  failedToResolveIssue: {
    defaultMessage: "Failed to resolve issue",
    id: "AGTfsc7LIQ",
    description: "Fallback error when resolving a CAT issue fails",
  },
  failedToEditImage: {
    defaultMessage: "Failed to edit image",
    id: "hxliLqIFq3",
    description: "Fallback error when an AI edit of a CAT image translation fails",
  },
  failedToRegenerateImage: {
    defaultMessage: "Failed to regenerate image",
    id: "g4IjA7F0HP",
    description: "Fallback error when regenerating a CAT image translation fails",
  },
  failedToUploadImage: {
    defaultMessage: "Failed to upload image",
    id: "RUamuSnsW6",
    description: "Fallback error when uploading a CAT image translation fails",
  },
  failedToUpdateImageMode: {
    defaultMessage: "Failed to update image mode",
    id: "q7Osr9MF9k",
    description: "Fallback error when toggling treat-as-image mode fails",
  },
  failedToUpdateVideoMode: {
    defaultMessage: "Failed to update video mode",
    id: "VaRVOa2ruT",
    description: "Fallback error when toggling treat-as-video mode fails",
  },
  failedToUpdateHiddenStrings: {
    defaultMessage: "Failed to update hidden strings",
    id: "1BOxhADmQk",
    description: "Fallback error when hiding or unhiding native CAT source strings fails",
  },
  cannotEditHiddenStringTranslation: {
    defaultMessage:
      "Hidden strings can't be edited from the Content Editor. Unhide the string in Crowdin first.",
    id: "QZMo6wMmMc",
    description: "Error when saving a translation for a hidden string",
  },
  cannotEditLockedStringTranslation: {
    defaultMessage:
      "Locked strings can't be edited from the Content Editor. Unlock the string first.",
    id: "77t4Y4uY0a",
    description: "Error when saving a translation for a locked Content Editor segment",
  },
  failedToUpdateLockedStrings: {
    defaultMessage: "Failed to update locked strings",
    id: "dKnvI39kVF",
    description: "Fallback error when locking or unlocking CAT segments fails",
  },
  failedToUpdateTags: {
    defaultMessage: "Failed to update tags",
    id: "NhGl4rmXJw",
    description: "Fallback error when adding or removing tags on native strings fails",
  },
  failedToUpdateDesignUrl: {
    defaultMessage: "Failed to update the design link",
    id: "mPZhCM184R",
    description: "Fallback error when setting or clearing a native string's design link fails",
  },
  failedToUpdateContext: {
    defaultMessage: "Failed to update the context",
    id: "eRqwNc8mJE",
    description: "Fallback error when setting or clearing a native string's context note fails",
  },
  failedToUpdateMaxLength: {
    defaultMessage: "Failed to update character limit",
    id: "ElyQMTBOLz",
    description: "Fallback error when updating a native segment max length fails",
  },
  failedToUpdateSourceText: {
    defaultMessage: "Unable to save source text",
    id: "ZOxMtkQ8RM",
    description: "Fallback error when saving a string's source text in the content editor fails",
  },
  failedToSplitSegment: {
    defaultMessage: "Unable to split the segment",
    id: "aDiwMZmUZm",
    description: "Fallback error when splitting a segment in the content editor fails",
  },
  failedToJoinSegments: {
    defaultMessage: "Unable to join the segments",
    id: "jOJtyfykAP",
    description:
      "Fallback error when joining a segment with the next one in the content editor fails",
  },
});
