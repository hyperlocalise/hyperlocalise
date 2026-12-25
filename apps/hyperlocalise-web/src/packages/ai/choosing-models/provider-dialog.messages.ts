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
export const providerDialogMessages = defineMessages({
  preferences: {
    defaultMessage: "Model preferences",
    id: "iklQOdhalO",
    description: "AI engine and job model selection · preferences",
  },
  providersHint: {
    defaultMessage:
      "Managed models use workspace credits. Connect a key to pay a provider directly.",
    id: "XN4eadcqdt",
    description: "AI engine and job model selection · providersHint",
  },
  chooseProvider: {
    defaultMessage: "Choose a provider",
    id: "/pDSTeBwbN",
    description: "AI engine and job model selection · chooseProvider",
  },
  connectTitle: {
    defaultMessage: "Connect {provider}",
    id: "AUyHTkL4GY",
    description: "AI engine and job model selection · connectTitle",
  },
  manageTitle: {
    defaultMessage: "Manage {provider}",
    id: "rVd96ktzJM",
    description: "AI engine and job model selection · manageTitle",
  },
  connectedTitle: {
    defaultMessage: "{provider} connected",
    id: "LGxftbfqop",
    description: "AI engine and job model selection · connectedTitle",
  },
  keyInfo: {
    defaultMessage:
      "{provider} bills you directly for models using this key. Connecting it keeps your current defaults.",
    id: "CZuhyJk2oa",
    description: "AI engine and job model selection · keyInfo",
  },
  apiKey: {
    defaultMessage: "API key",
    id: "LvKgRG97mS",
    description: "AI engine and job model selection · apiKey",
  },
  placeholder: {
    defaultMessage: "Enter your {provider} API key",
    id: "10dJeFjlhS",
    description: "AI engine and job model selection · placeholder",
  },
  showKey: {
    defaultMessage: "Show API key",
    id: "HXDlcFikiq",
    description: "AI engine and job model selection · showKey",
  },
  hideKey: {
    defaultMessage: "Hide API key",
    id: "g2w6pvtwdi",
    description: "AI engine and job model selection · hideKey",
  },
  validate: {
    defaultMessage: "Validate and connect",
    id: "Am23/r3cMB",
    description: "AI engine and job model selection · validate",
  },
  cancel: {
    defaultMessage: "Cancel",
    id: "ejvMTCGYY7",
    description: "AI engine and job model selection · cancel",
  },
  replace: {
    defaultMessage: "Replace key",
    id: "xurAbR8jI0",
    description: "AI engine and job model selection · replace",
  },
  replaceTitle: {
    defaultMessage: "Replace {provider} key",
    id: "Pogn1x4ZEx",
    description: "Title of the dialog that takes a new API key for a connected provider",
  },
  connected: {
    defaultMessage: "Connected",
    id: "rx7VS/D6FI",
    description: "Says that a provider in the list already has an API key",
  },
  keyRequired: {
    defaultMessage: "Enter an API key.",
    id: "a3KeyqsmTS",
    description: "Error under the API key field of a provider when it is empty",
  },
  remove: {
    defaultMessage: "Disconnect",
    id: "iz316RcnXu",
    description: "AI engine and job model selection · remove",
  },
  removeTitle: {
    defaultMessage: "Disconnect {provider}?",
    id: "Asa7VbnLYc",
    description: "AI engine and job model selection · removeTitle",
  },
  removeInfo: {
    defaultMessage: "Jobs and automations that use this key fail until you connect it again.",
    id: "q0PTo4NtAV",
    description: "AI engine and job model selection · removeInfo",
  },
  removeWarning: {
    defaultMessage: "To connect again, you need the API key.",
    id: "rWggG3CSUw",
    description:
      "AI engine and job model selection · warning in the question before a provider is disconnected",
  },
  removeConfirm: {
    defaultMessage: "Disconnect {provider}",
    id: "og9w8tItmn",
    description:
      "AI engine and job model selection · button that disconnects a provider, in the question before it",
  },
  blocked: {
    defaultMessage: "Used by {tasks}. Change those defaults before disconnecting.",
    id: "43vouSJ4/x",
    description: "AI engine and job model selection · blocked",
  },
  keyError: {
    defaultMessage:
      "Couldn't validate this key. Check the key and its model access, then try again.",
    id: "DdV807Wyc3",
    description: "AI engine and job model selection · keyError",
  },
  keyErrorNoModel: {
    defaultMessage: "Couldn't validate this key. Check the key, then try again.",
    id: "4SK5TBoG+X",
    description:
      "Shown when the provider of a translation engine refused an API key or could not be reached",
  },
  deleteFailed: {
    defaultMessage: "Couldn't disconnect {provider}",
    id: "PJWgdP0Ymh",
    description: "AI engine and job model selection · deleteFailed",
  },
  deleteFailedReason: {
    defaultMessage: "Check your model defaults and try again.",
    id: "Z32gJRMe1Y",
    description:
      "AI engine and job model selection · what to do when a provider could not be disconnected",
  },
  done: {
    defaultMessage: "Done",
    id: "FoNNjU1LLc",
    description: "AI engine and job model selection · done",
  },
  choose: {
    defaultMessage: "Choose model",
    id: "GdJx201KAP",
    description: "AI engine and job model selection · choose",
  },
  success: {
    defaultMessage:
      "Select your key in the model picker to use it. Your workspace defaults are unchanged.",
    id: "t2sfIOY2Zy",
    description: "AI engine and job model selection · success",
  },
  validationHint: {
    defaultMessage: "Use a key with access to {model} for validation.",
    id: "zjAvsoeLQR",
    description: "AI engine and job model selection · validationHint",
  },
});
