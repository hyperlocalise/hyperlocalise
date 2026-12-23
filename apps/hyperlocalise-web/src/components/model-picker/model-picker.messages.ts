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
export const modelMessages = defineMessages({
  title: {
    defaultMessage: "AI engine",
    id: "gSAuScLwel",
    description: "AI engine and job model selection · title",
  },
  intro: {
    defaultMessage: "Choose a default model for each task. You can change it for individual jobs.",
    id: "aL9eFS4Wk2",
    description: "AI engine and job model selection · intro",
  },
  preferences: {
    defaultMessage: "Model preferences",
    id: "iklQOdhalO",
    description: "AI engine and job model selection · preferences",
  },
  translation: {
    defaultMessage: "Translation",
    id: "VIvFrF9Lfj",
    description: "AI engine and job model selection · translation",
  },
  translationHint: {
    defaultMessage: "File and batch translations, including automations.",
    id: "zjWkVtouca",
    description: "AI engine and job model selection · translationHint",
  },
  ask: {
    defaultMessage: "Ask",
    id: "1HCijfHZs1",
    description: "AI engine and job model selection · ask",
  },
  askHint: {
    defaultMessage: "Chat and workspace questions.",
    id: "0rrFhNtY0Y",
    description: "AI engine and job model selection · askHint",
  },
  coding: {
    defaultMessage: "Coding",
    id: "lZugV7Hy+A",
    description: "AI engine and job model selection · coding",
  },
  codingHint: {
    defaultMessage: "Repository changes and coding automations.",
    id: "YAvxgqf+6u",
    description: "AI engine and job model selection · codingHint",
  },
  proofreading: {
    defaultMessage: "Proofreading",
    id: "kv5WNt6Efo",
    description: "AI engine and job model selection · proofreading",
  },
  proofreadingHint: {
    defaultMessage: "Explain issues found during AI quality checks.",
    id: "qFqs2Q9BNT",
    description: "AI engine and job model selection · proofreadingHint",
  },
  providers: {
    defaultMessage: "Providers & API keys",
    id: "f8FCmT5iX4",
    description: "AI engine and job model selection · providers",
  },
  providersHint: {
    defaultMessage:
      "Managed models use workspace credits. Connect a key to pay a provider directly.",
    id: "XN4eadcqdt",
    description: "AI engine and job model selection · providersHint",
  },
  connected: {
    defaultMessage: "Connected",
    id: "lP6TpBI/L0",
    description: "AI engine and job model selection · connected",
  },
  notConnected: {
    defaultMessage: "Not connected",
    id: "7d98YJS86Q",
    description: "AI engine and job model selection · notConnected",
  },
  manage: {
    defaultMessage: "Manage",
    id: "JtTAO1nqfU",
    description: "AI engine and job model selection · manage",
  },
  connect: {
    defaultMessage: "Connect",
    id: "zaUczcYljb",
    description: "AI engine and job model selection · connect",
  },
  connectProvider: {
    defaultMessage: "Connect a provider",
    id: "3kNXLuRP7y",
    description: "AI engine and job model selection · connectProvider",
  },
  yourKey: {
    defaultMessage: "Your key",
    id: "0qjlc64U+J",
    description: "AI engine and job model selection · yourKey",
  },
  managed: {
    defaultMessage: "Managed",
    id: "HYQSWqh0Qt",
    description: "AI engine and job model selection · managed",
  },
  managedHeading: {
    defaultMessage: "Managed · Workspace credits",
    id: "wooVH4HJn3",
    description: "AI engine and job model selection · managedHeading",
  },
  ownHeading: {
    defaultMessage: "Your {provider} key",
    id: "F71nj5K1OB",
    description: "AI engine and job model selection · ownHeading",
  },
  keyHint: {
    defaultMessage: "Use your {provider} API key",
    id: "O6GRF+QJha",
    description: "AI engine and job model selection · keyHint",
  },
  verified: {
    defaultMessage: "Verified {date}",
    id: "hU0TI+yS2U",
    description: "AI engine and job model selection · verified",
  },
  included: {
    defaultMessage: "Included models",
    id: "TtdThwPuOZ",
    description: "AI engine and job model selection · included",
  },
  includedHint: {
    defaultMessage: "Text to speech, transcription, image and video generation",
    id: "luOa78ATGw",
    description: "AI engine and job model selection · includedHint",
  },
  view: {
    defaultMessage: "View models",
    id: "zpomKOj4VZ",
    description: "AI engine and job model selection · view",
  },
  hide: {
    defaultMessage: "Hide models",
    id: "pwQ6lf9z/S",
    description: "AI engine and job model selection · hide",
  },
  search: {
    defaultMessage: "Search models…",
    id: "dqLim2j3Z2",
    description: "AI engine and job model selection · search",
  },
  empty: {
    defaultMessage: "No models found",
    id: "TiuGC2PCvj",
    description: "AI engine and job model selection · empty",
  },
  inherit: {
    defaultMessage: "Use translation default",
    id: "DBR+0QMFIL",
    description: "AI engine and job model selection · inherit",
  },
  job: {
    defaultMessage: "Model for this job",
    id: "AJLc3wOpVK",
    description: "AI engine and job model selection · job",
  },
  model: {
    defaultMessage: "Model",
    id: "xUUeklfrB9",
    description: "AI engine and job model selection · model",
  },
  connection: {
    defaultMessage: "Connection",
    id: "vuseDcIbZV",
    description: "AI engine and job model selection · connection",
  },
  inherited: {
    defaultMessage: "Using the translation default. Choose another model for this job only.",
    id: "9zhj3pvtdt",
    description: "AI engine and job model selection · inherited",
  },
  override: {
    defaultMessage: "This job uses workspace credits. The translation default stays {model}.",
    id: "m19JRklCrU",
    description: "AI engine and job model selection · override",
  },
  ownOverride: {
    defaultMessage: "This job uses your {provider} key. The translation default stays {model}.",
    id: "5MCJCIAuFh",
    description: "AI engine and job model selection · ownOverride",
  },
  loadFailed: {
    defaultMessage: "Couldn’t load models. Try again.",
    id: "DXeFioAgWw",
    description: "AI engine and job model selection · loadFailed",
  },
  retry: {
    defaultMessage: "Retry",
    id: "BJWa6yp7s5",
    description: "AI engine and job model selection · retry",
  },
  saveFailed: {
    defaultMessage: "Couldn’t save this model. Check the connection and try again.",
    id: "k3H5OVAozi",
    description: "AI engine and job model selection · saveFailed",
  },
  saved: {
    defaultMessage: "Model updated",
    id: "whBaV3U/o8",
    description: "AI engine and job model selection · saved",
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
  validating: {
    defaultMessage: "Validating…",
    id: "usSTnl+/9q",
    description: "AI engine and job model selection · validating",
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
    defaultMessage: "Jobs and automations using this key will fail until you reconnect it.",
    id: "it3zqfwk1E",
    description: "AI engine and job model selection · removeInfo",
  },
  blocked: {
    defaultMessage: "Used by {tasks}. Change those defaults before disconnecting.",
    id: "43vouSJ4/x",
    description: "AI engine and job model selection · blocked",
  },
  keyError: {
    defaultMessage:
      "Couldn’t validate this key. Check the key and its model access, then try again.",
    id: "Dv/+0btHzg",
    description: "AI engine and job model selection · keyError",
  },
  deleteFailed: {
    defaultMessage: "Couldn’t disconnect this provider. Check your model defaults and try again.",
    id: "AC/yqcGUZz",
    description: "AI engine and job model selection · deleteFailed",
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
  missing: {
    defaultMessage: "This key is no longer connected. Choose another model.",
    id: "bUV+Nnz1nV",
    description: "AI engine and job model selection · missing",
  },
  noAccess: {
    defaultMessage: "You do not have permission to manage AI providers in this workspace.",
    id: "9K0GPXNq96",
    description: "AI engine and job model selection · noAccess",
  },
  validationHint: {
    defaultMessage: "Use a key with access to {model} for validation.",
    id: "zjAvsoeLQR",
    description: "AI engine and job model selection · validationHint",
  },
  unavailable: {
    defaultMessage: "Model selection is unavailable. This job will use the translation default.",
    id: "XqyHqNStnC",
    description: "AI engine and job model selection · unavailable",
  },
  machineTranslationHeading: {
    defaultMessage: "Machine translation · Workspace credits",
    id: "MNb2EhSCkl",
    description:
      "Heading of the group of machine translation engines, such as Lara, in the model picker. Their use is paid from the workspace's credits",
  },
  laraLimits: {
    defaultMessage:
      "Lara is billed per source character, for each target language. It doesn’t use guidelines, custom instructions, glossary terms or screenshots.",
    id: "L08TRGNa21",
    description:
      "Shown beside the model picker when Lara, a machine translation engine, is chosen: how it is charged and what it ignores",
  },
  laraEditorSuggestions: {
    defaultMessage:
      "Suggestions for strings in the Content Editor use it too, without an explanation.",
    id: "sBQ/56HEnS",
    description:
      "Follows the note about Lara on the AI engine page when Lara is the translation default: AI suggestions in the Content Editor also come from Lara, which gives no reason for its choices",
  },
  laraThinkNote: {
    defaultMessage: "Lara Think is slower than Lara and costs more per character.",
    id: "IPG3O3LrRa",
    description:
      "Follows the note about Lara where Lara Think, Lara's reasoning mode, can be or is chosen. Lara and Lara Think are product names",
  },
  estimating: {
    defaultMessage: "Estimating cost…",
    id: "R8N4IKcyfm",
    description: "Shown while the cost of a Lara translation is worked out",
  },
  estimateCost: {
    defaultMessage: "Estimated cost: {cost}",
    id: "yIAXldpXgf",
    description: "Estimated price of a Lara translation. {cost} is an amount such as $1.20",
  },
  estimateCostUnder: {
    defaultMessage: "Estimated cost: under {cost}",
    id: "WmSsUJr6em",
    description:
      "Estimated price of a very small Lara translation. {cost} is the smallest amount shown, such as $0.01",
  },
  estimateCostUnavailable: {
    defaultMessage: "Estimated cost isn’t available right now",
    id: "OAv7D7AUT1",
    description:
      "Shown instead of the estimated price of a Lara translation when no price is known",
  },
  estimateWords: {
    defaultMessage: "{words, plural, one {# word} other {# words}}",
    id: "fIBl4CU9Lz",
    description: "Source words in a Lara translation, the {words} of the estimated size",
  },
  estimateCharacters: {
    defaultMessage: "{characters, plural, one {# character} other {# characters}}",
    id: "FB4cXgXRNR",
    description:
      "Source characters a Lara translation is billed by, the {characters} of the estimated size",
  },
  estimateSize: {
    defaultMessage: "{words} ({characters}), counted once per language",
    id: "NH3QY6SYbA",
    description:
      "Size of a Lara translation beside its estimated price, such as 900 words (5,400 characters), counted once per language. A string counts again for each target language",
  },
  estimateMemory: {
    defaultMessage: "Exact translation memory matches aren’t included.",
    id: "uN8rHTwLSX",
    description: "Under the estimated price of a Lara translation: memory matches are free",
  },
  estimateMemoryUnchecked: {
    defaultMessage:
      "There are too many strings to check for translation memory matches, so the cost may be lower.",
    id: "iSeWqTxrz7",
    description: "Under the estimated price of a very large Lara translation",
  },
  estimateUncounted: {
    defaultMessage:
      "{count, plural, one {# file isn’t} other {# files aren’t}} counted yet, because the strings are still being read.",
    id: "SVvXxpXcfY",
    description:
      "Under the estimated price of a Lara translation: files that were just uploaded are left out of it",
  },
  estimateMarkup: {
    defaultMessage: "Files with a lot of markup can cost more.",
    id: "XDEdROBIYz",
    description:
      "Under the estimated price of a Lara translation of files: tags in HTML and similar files are sent as longer placeholders, which are charged too",
  },
  estimateNothing: {
    defaultMessage: "Lara has nothing to translate here, so it costs nothing.",
    id: "/rRvjO2FlF",
    description:
      "Shown instead of the estimated price of a Lara translation when no string needs it in the chosen languages",
  },
  estimateFailed: {
    defaultMessage: "Couldn’t estimate the cost.",
    id: "ILGNTCRooa",
    description:
      "Shown when working out the price of a Lara translation failed, before a Retry button",
  },
  close: {
    defaultMessage: "Close",
    id: "9M4be9lRB5",
    description: "AI engine and job model selection · close",
  },
});
