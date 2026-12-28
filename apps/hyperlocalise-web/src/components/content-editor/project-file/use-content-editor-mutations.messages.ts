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
    defaultMessage: "Couldn't save. The string's source file is missing.",
    id: "arB1pWcLxF",
    description: "Error when a CAT mutation cannot resolve the segment source path",
  },
  sourceChangedSinceLoaded: {
    defaultMessage:
      "The source text changed after you opened it. Check the new source, then save or approve again.",
    id: "1DbKVEsAbF",
    description: "Shown when a save is refused because the string's source text changed first",
  },
  otherTextSavedBy: {
    defaultMessage: "{name} saved “{text}” first. Save again to replace it.",
    id: "9CB5uHdxOP",
    description:
      "Under one translation of several identical strings, after its save was refused. {name} is the person who saved first, {text} their translation",
  },
  otherTextSaved: {
    defaultMessage: "Someone else saved “{text}” first. Save again to replace it.",
    id: "CNXNEujtna",
    description:
      "Under one translation of several identical strings, after its save was refused, when it is not known who saved first. {text} is their translation",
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
    defaultMessage: "Couldn't save the translation",
    id: "xK9nO6qYRI",
    description: "Fallback error when saving a CAT translation fails",
  },
  failedToPostComment: {
    defaultMessage: "Couldn't post the comment",
    id: "1jK5D89usJ",
    description: "Fallback error when posting a CAT comment fails",
  },
  failedToDeleteComments: {
    defaultMessage: "Couldn't delete the comments",
    id: "Y7EusfIP8F",
    description: "Fallback error when deleting the comments on several strings fails",
  },
  failedToResolveIssue: {
    defaultMessage: "Couldn't resolve the issue",
    id: "Lp4VpXlbSx",
    description: "Fallback error when resolving a CAT issue fails",
  },
  failedToEditImage: {
    defaultMessage: "Couldn't edit the image",
    id: "YbGzayzldX",
    description: "Fallback error when an AI edit of a CAT image translation fails",
  },
  failedToRegenerateImage: {
    defaultMessage: "Couldn't regenerate the image",
    id: "2tuqu0YO1f",
    description: "Fallback error when regenerating a CAT image translation fails",
  },
  failedToUploadImage: {
    defaultMessage: "Couldn't upload the image",
    id: "62EZwygapr",
    description: "Fallback error when uploading a CAT image translation fails",
  },
  failedToUpdateImageMode: {
    defaultMessage: "Couldn't update the image mode",
    id: "73oK0JYtLI",
    description: "Fallback error when toggling treat-as-image mode fails",
  },
  failedToUpdateVideoMode: {
    defaultMessage: "Couldn't update the video mode",
    id: "UcC0hUH7+p",
    description: "Fallback error when toggling treat-as-video mode fails",
  },
  failedToUpdateHiddenStrings: {
    defaultMessage: "Couldn't update hidden strings",
    id: "ZwTalP1XE4",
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
    defaultMessage: "Couldn't update locked strings",
    id: "Pw/s7jEjwW",
    description: "Fallback error when locking or unlocking CAT segments fails",
  },
  failedToUpdateTags: {
    defaultMessage: "Couldn't update tags",
    id: "inuiX4UlF2",
    description: "Fallback error when adding or removing tags on native strings fails",
  },
  failedToUpdateDesignUrl: {
    defaultMessage: "Couldn't update the design link",
    id: "PogIzkuXhF",
    description: "Fallback error when setting or clearing a native string's design link fails",
  },
  failedToUpdateContext: {
    defaultMessage: "Couldn't update the context",
    id: "HDXhzeaFf4",
    description: "Fallback error when setting or clearing a native string's context note fails",
  },
  failedToUpdateMaxLength: {
    defaultMessage: "Couldn't update the character limit",
    id: "g/RVea0mJj",
    description: "Fallback error when updating a native segment max length fails",
  },
  failedToUpdateSourceText: {
    defaultMessage: "Couldn't save the source text",
    id: "rEWPrFf/05",
    description: "Fallback error when saving a string's source text in the content editor fails",
  },
  failedToSplitSegment: {
    defaultMessage: "Couldn't split the string",
    id: "jbm73w1Hk+",
    description: "Fallback error when splitting a segment in the content editor fails",
  },
  failedToJoinSegments: {
    defaultMessage: "Couldn't join the strings",
    id: "UOGlDizAGl",
    description:
      "Fallback error when joining a segment with the next one in the content editor fails",
  },
});
