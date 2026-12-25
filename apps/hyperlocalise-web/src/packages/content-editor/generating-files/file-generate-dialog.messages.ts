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

import type { ContentEditorFileViewerId } from "@/packages/content-editor/showing-files/file-viewer-id";

export const fileGenerateDialogMessages = defineMessages({
  regenerate: {
    defaultMessage: "Regenerate",
    id: "xVvlWpH5FH",
    description: "Button to regenerate the translated file with the agent in CAT File view",
  },
  generate: {
    defaultMessage: "Generate",
    id: "QhDAk8yitQ",
    description: "Button to generate the first translated file with AI in CAT File view",
  },
  generateDialogTitle: {
    defaultMessage: "Generate translation",
    id: "BydbarlJgJ",
    description: "Title for the CAT file view AI generate dialog when no target exists",
  },
  regenerateDialogTitle: {
    defaultMessage: "Regenerate translation",
    id: "yXsvLbPLZX",
    description: "Title for the CAT file view AI regenerate dialog when a target exists",
  },
  generateDialogDescription: {
    defaultMessage:
      "Add optional instructions for the AI model, then generate the translated file.",
    id: "1j5qZoDR84",
    description: "Description for the CAT file view AI generate/regenerate dialog",
  },
  generatePromptLabel: {
    defaultMessage: "Instructions for the model",
    id: "iK15Pu+eHU",
    description: "Label for the optional AI prompt textarea in CAT file view generate dialog",
  },
  generatePromptPlaceholderImage: {
    defaultMessage: "e.g. Keep the logo unchanged and translate on-screen text only.",
    id: "wGWzsLB7PP",
    description: "Placeholder for AI prompt when generating a translated image in CAT file view",
  },
  generatePromptPlaceholderVideo: {
    defaultMessage: "e.g. Keep the logo visible and match the original pacing and tone.",
    id: "nHm2321vb2",
    description: "Placeholder for AI prompt when generating a translated video in CAT file view",
  },
  generatePromptPlaceholderDocument: {
    defaultMessage: "e.g. Keep product names in English and preserve MDX components.",
    id: "XeXZ1sE3tK",
    description:
      "Placeholder for AI prompt when generating a translated Markdown/MDX document in CAT file view",
  },
  generatePromptPlaceholderHtml: {
    defaultMessage: "e.g. Keep product names in English and preserve HTML structure.",
    id: "D9fXWFcqNL",
    description:
      "Placeholder for AI prompt when generating a translated HTML document in CAT file view",
  },
  generatePromptPlaceholderDocx: {
    defaultMessage: "e.g. Preserve heading styles and leave company names untranslated.",
    id: "IbH+KBJEVh",
    description:
      "Placeholder for AI prompt when generating a translated Word file in CAT file view",
  },
  generatePromptPlaceholderXlsx: {
    defaultMessage: "e.g. Keep column headers formal and do not translate formula cells.",
    id: "Sgqu6sf3FE",
    description:
      "Placeholder for AI prompt when generating a translated spreadsheet in CAT file view",
  },
  generatePromptPlaceholderPptx: {
    defaultMessage: "e.g. Keep speaker notes concise and preserve slide layout.",
    id: "7F+nlF4WOX",
    description:
      "Placeholder for AI prompt when generating a translated presentation in CAT file view",
  },
  generatePromptPlaceholderDefault: {
    defaultMessage: "e.g. Add tone, terminology, or layout preferences for the model.",
    id: "VFu590psFB",
    description: "Fallback placeholder for AI prompt in CAT file view generate dialog",
  },
  generateFailed: {
    defaultMessage: "Couldn't generate the file",
    id: "bh/swl5LU5",
    description:
      "In the dialog that generates a translated file with AI, when it failed. The reason follows",
  },
  generateDialogCancel: {
    defaultMessage: "Cancel",
    id: "06WDA4hoab",
    description: "Cancel button in the CAT file view AI generate dialog",
  },
});

export function contentEditorFileGeneratePromptPlaceholderMessage(
  viewerId: ContentEditorFileViewerId | null,
) {
  switch (viewerId) {
    case "image":
      return fileGenerateDialogMessages.generatePromptPlaceholderImage;
    case "video":
      return fileGenerateDialogMessages.generatePromptPlaceholderVideo;
    case "markdown":
      return fileGenerateDialogMessages.generatePromptPlaceholderDocument;
    case "html":
      return fileGenerateDialogMessages.generatePromptPlaceholderHtml;
    case "docx":
      return fileGenerateDialogMessages.generatePromptPlaceholderDocx;
    case "xlsx":
      return fileGenerateDialogMessages.generatePromptPlaceholderXlsx;
    case "pptx":
      return fileGenerateDialogMessages.generatePromptPlaceholderPptx;
    default:
      return fileGenerateDialogMessages.generatePromptPlaceholderDefault;
  }
}

export const generateImageMessages = defineMessages({
  localise: {
    id: "9TekTcXyPW",
    defaultMessage: "Localise image",
    description: "Image viewer: localise",
  },
  regenerate: {
    id: "hX5nMex6ry",
    defaultMessage: "Regenerate image",
    description: "Image viewer: regenerate",
  },
  saveLocalise: {
    id: "bIhHNqhcPu",
    defaultMessage: "Save & localise",
    description: "Image viewer: saveLocalise",
  },
  saveRegenerate: {
    id: "vonS0Ty/WO",
    defaultMessage: "Save & regenerate",
    description: "Image viewer: saveRegenerate",
  },
  localising: {
    id: "udZvNdZyMU",
    defaultMessage: "Localising image…",
    description: "Image viewer: localising",
  },
  generateDescription: {
    id: "yeGOLY++rb",
    defaultMessage:
      "Adapt this image for {locale}, including its wording, tone, cultural context, and layout.",
    description: "Image viewer: generateDescription",
  },
  layerContext: {
    id: "Ljer+URKhu",
    defaultMessage:
      "Uses {count, plural, one {# text layer} other {# text layers}} with your saved wording and instructions.",
    description: "Image viewer: layerContext",
  },
  noLayerContext: {
    id: "AURVSCrpqB",
    defaultMessage:
      "Uses the original image. Extract text layers first when you need exact wording or replacements.",
    description: "Image viewer: noLayerContext",
  },
  additionalInstructions: {
    id: "GIDnN6ezS4",
    defaultMessage: "Additional image instructions",
    description: "Image viewer: additionalInstructions",
  },
  additionalPlaceholder: {
    id: "lIRYmBIWre",
    defaultMessage:
      "For example: adapt the tone for this audience, keep the logo, and preserve the colour palette.",
    description: "Image viewer: additionalPlaceholder",
  },
  generationError: {
    id: "gjfzl1xyEX",
    defaultMessage: "Couldn't localise the image. Your instructions are still here. Try again.",
    description: "Image viewer: generationError",
  },
});
