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

export const jobFailureCodeMessages = defineMessages({
  timedOut: {
    defaultMessage: "Translation took too long and timed out. Retrying usually works.",
    id: "jrugIUKi2v",
    description: "Job failure reason when translation timed out",
  },
  leftoverLocales: {
    defaultMessage: "Some languages didn't finish. This is usually temporary.",
    id: "v1KLmya1dC",
    description: "Job failure reason when some locales were left unfinished",
  },
  sourceFileMissing: {
    defaultMessage: "The source file could not be found. It may have been deleted or moved.",
    id: "qN5vH5cFIw",
    description: "Job failure reason when the source file no longer exists",
  },
  sourceFileUnavailable: {
    defaultMessage: "The source file couldn't be downloaded.",
    id: "ZOQ2tKE1Jn",
    description: "Job failure reason when the source file could not be fetched",
  },
  sourceTextUnavailable: {
    defaultMessage: "The source text couldn't be read from the file.",
    id: "0uY8+g+/P5",
    description: "Job failure reason when no source text could be read",
  },
  sourceFileInvalid: {
    defaultMessage: "The source file couldn't be parsed. Check that it is a supported, valid file.",
    id: "FHInczqkpK",
    description: "Job failure reason when the source file could not be parsed",
  },
  invalidJob: {
    defaultMessage: "This job's settings are invalid, so it couldn't run.",
    id: "hqdHQFXJzw",
    description: "Job failure reason when the job input or type is invalid",
  },
  projectMissing: {
    defaultMessage: "The project for this job no longer exists.",
    id: "6ghouuTHvo",
    description: "Job failure reason when the project was deleted",
  },
  imageFailed: {
    defaultMessage: "The image couldn't be translated.",
    id: "cTr+8INKam",
    description: "Job failure reason when image translation failed",
  },
  videoFailed: {
    defaultMessage: "The video couldn't be translated.",
    id: "q5WTBFILTP",
    description: "Job failure reason when video translation failed",
  },
  videoUnreadable: {
    defaultMessage: "The video's length couldn't be read. Export it again as an MP4.",
    id: "/Hxjhv9wT3",
    description: "Job failure reason when a video file is damaged or has no length",
  },
  videoLength: {
    defaultMessage: "Only videos of 3 to 30 seconds can be translated.",
    id: "UNCQyjMxKI",
    description: "Job failure reason when a video is too short or too long to translate",
  },
  videoRegionBlocked: {
    defaultMessage: "Video translation isn't available in your region yet.",
    id: "hDvTN5ecId",
    description: "Job failure reason when the AI provider does not serve the region",
  },
  videoModelUnavailable: {
    defaultMessage: "The video model isn't available right now. Retry later.",
    id: "EBsCknJfxb",
    description: "Job failure reason when the AI model for videos cannot be used",
  },
  creditsExhausted: {
    defaultMessage: "Your workspace is out of AI credits. Add credits, then retry.",
    id: "5yOeakcU5Y",
    description: "Job failure reason when the workspace has no AI credits left",
  },
  creditTooLow: {
    defaultMessage:
      "This job needs more AI credit than your workspace has left. Add credit, translate less at once, or choose another model.",
    id: "P/jCgcMPos",
    description:
      "Job failure reason when the credit left does not cover what the job is expected to cost",
  },
  aiDisabled: {
    defaultMessage: "AI translation isn't enabled for this workspace.",
    id: "K22gtW3611",
    description: "Job failure reason when AI features are not available",
  },
  aiSwitchedOff: {
    defaultMessage:
      "AI is switched off for this project. An admin can switch it on in the project, team or workspace settings.",
    id: "QIoCfx9iVz",
    description: "Job failure reason when an admin has switched AI off for the project",
  },
  aiCheckFailed: {
    defaultMessage: "AI usage couldn't be checked. Retry in a few minutes.",
    id: "GouwKj6LlS",
    description: "Job failure reason when the AI usage check failed",
  },
  editorOnly: {
    defaultMessage: "This file type has to be translated in the editor.",
    id: "4kR6n0D7eD",
    description: "Job failure reason for office files that need manual translation",
  },
  projectWriteBackFailed: {
    defaultMessage:
      "None of the translations matched a string in this file, so nothing was saved to the project. Check the file's Import filters, then run the job again.",
    id: "d2Vw1I8vz1",
    description:
      "Job failure reason when a file job's translations matched none of the file's strings in the project, usually because of the file's Import filters",
  },
  providerKeyRejected: {
    defaultMessage:
      "The AI provider refused this workspace's API key. Check or replace the key in AI engine, or pick another model, then run the job again.",
    id: "DpDIxhIjy+",
    description: "Job failure reason when the AI provider refused the workspace's own API key",
  },
  translationFailed: {
    defaultMessage: "The translation model returned an error. Retrying usually works.",
    id: "9ewv+9iYs3",
    description: "Job failure reason when translation failed for an unspecified reason",
  },
  modelRateLimited: {
    defaultMessage:
      "The AI provider was too busy and kept refusing requests. Try again in a few minutes.",
    id: "XDX3Hsz9Fl",
    description: "Job failure reason when the AI provider rate limited the job",
  },
  modelTimeout: {
    defaultMessage: "The AI model took too long to answer. Try again in a few minutes.",
    id: "tBpcI7egGS",
    description: "Job failure reason when AI model calls timed out",
  },
  modelUnavailable: {
    defaultMessage: "The AI provider was unavailable. Try again in a few minutes.",
    id: "w0EqzyCUZ9",
    description: "Job failure reason when the AI provider had an outage",
  },
  modelAuthFailed: {
    defaultMessage:
      "The AI provider refused our access. This is a problem on our side. Contact support if it keeps happening.",
    id: "X/3CjZcjT3",
    description: "Job failure reason when the AI provider refused Hyperlocalise's own credentials",
  },
  modelQuotaExhausted: {
    defaultMessage:
      "Our account with the AI provider reached its limit. This is a problem on our side. Contact support if it keeps happening.",
    id: "ja4+VYxeYJ",
    description: "Job failure reason when Hyperlocalise's own AI provider account ran out of quota",
  },
  modelNotFound: {
    defaultMessage:
      "The AI model for this job isn't available. This is a problem on our side. Contact support if it keeps happening.",
    id: "fIhz2U9xxW",
    description: "Job failure reason when the AI provider does not know the model",
  },
  modelRequestRejected: {
    defaultMessage:
      "The AI provider rejected the request. This is a problem on our side. Contact support if it keeps happening.",
    id: "Bf9k/mJ/Gx",
    description: "Job failure reason when the AI provider called the request invalid",
  },
  modelInputTooLong: {
    defaultMessage:
      "Some strings are too long for the AI model. Shorten or split them, or translate them in the editor.",
    id: "3UqAoTvSQr",
    description: "Job failure reason when source strings exceed the AI model's input limit",
  },
  modelLanguageUnsupported: {
    defaultMessage:
      "The chosen translation engine doesn't support some of the languages. Pick another model for them, then run the job again.",
    id: "3gEXbVQjN3",
    description:
      "Job failure reason when the translation engine does not translate a source or target language",
  },
  contentFiltered: {
    defaultMessage:
      "The AI provider's content filter blocked some strings. Translate them in the editor.",
    id: "NzeaUXA1SW",
    description: "Job failure reason when the AI provider's content filter blocked strings",
  },
  outputTruncated: {
    defaultMessage:
      "Some translations were cut off because they are too long for the AI model. Shorten or split the strings, or translate them in the editor.",
    id: "gWyTjCBMtr",
    description: "Job failure reason when AI answers were cut off at the length limit",
  },
  emptyAnswer: {
    defaultMessage:
      "The AI model returned no translation for some strings. Try again, or translate them in the editor.",
    id: "n1XCOuXsJ5",
    description: "Job failure reason when the AI model answered without text",
  },
  validationFailed: {
    defaultMessage:
      "Some translations broke placeholders or formatting, even after corrections. Translate those strings in the editor.",
    id: "T8lud38gVB",
    description: "Job failure reason when AI answers kept breaking placeholders or the file format",
  },
  providerQuotaExhausted: {
    defaultMessage:
      "This workspace's account with the AI provider reached its limit. Check the account's plan and billing, or pick another model, then run the job again.",
    id: "LGup/+t2P5",
    description:
      "Job failure reason when the workspace's own account with the AI provider ran out of quota or credit",
  },
  providerModelNotFound: {
    defaultMessage:
      "The AI provider doesn't offer the chosen model to this workspace's API key. Pick another model in AI engine, then run the job again.",
    id: "ePtY/Waq3V",
    description:
      "Job failure reason when the workspace's own AI provider key can't use the chosen model",
  },
  answerRejected: {
    defaultMessage:
      "Some translations copied the source text, missed a glossary term or were too long, even after corrections. Translate those strings in the editor.",
    id: "VzzuBSM4U5",
    description: "Job failure reason when AI answers kept failing the checks on their content",
  },
  translationSaveFailed: {
    defaultMessage: "Some translations couldn't be saved. Try again.",
    id: "Qn2cHpxRwG",
    description: "Job failure reason when finished translations could not be stored",
  },
  noAnswer: {
    defaultMessage: "The translation stopped before every string was answered. Try again.",
    id: "e5z8RISefx",
    description: "Job failure reason when strings were never answered and no error was recorded",
  },
  localePrepareFailed: {
    defaultMessage: "Some languages couldn't be prepared for translation. Try again.",
    id: "XKey56MQV2",
    description: "Job failure reason when languages failed before translation started",
  },
  outputAssemblyFailed: {
    defaultMessage: "The translations finished, but the file couldn't be built.",
    id: "A3bheaFot8",
    description: "Job failure reason when the translated file could not be written",
  },
  noReason: {
    defaultMessage:
      "No reason was recorded. Retry the job, or contact support if it keeps failing.",
    id: "Y9BFEryYpY",
    description: "Job failure notice text when the failure has no recorded reason",
  },
});

export const jobRetryCauseMessages = defineMessages({
  rateLimited: {
    defaultMessage: "The AI provider is busy.",
    id: "Wfbj0QNVXZ",
    description: "Why a language waits for an automatic retry: the AI provider rate limited us",
  },
  timeout: {
    defaultMessage: "The AI model took too long to answer.",
    id: "Ud9L5Rg6ch",
    description: "Why a language waits for an automatic retry: AI model calls timed out",
  },
  unavailable: {
    defaultMessage: "The AI provider is unavailable.",
    id: "pkE+tf+dkk",
    description: "Why a language waits for an automatic retry: the AI provider has an outage",
  },
  other: {
    defaultMessage: "Some strings couldn't be translated yet.",
    id: "LMijlIQfza",
    description: "Why a language waits for an automatic retry, when the cause has no own text",
  },
});
