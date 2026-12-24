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
    defaultMessage: "Couldn't load models. Try again.",
    id: "PnhvxmKAvz",
    description: "AI engine and job model selection · loadFailed",
  },
  retry: {
    defaultMessage: "Try again",
    id: "cQ2cUbVRbZ",
    description: "AI engine and job model selection · retry",
  },
  saveFailed: {
    defaultMessage: "Couldn't save this model",
    id: "eEATy4zy1q",
    description: "Title of the message under a model preference that was not saved",
  },
  saveFailedFix: {
    defaultMessage: "Check the connection and try again.",
    id: "qyIBJyBrar",
    description: "What to do about a model preference that was not saved",
  },
  saved: {
    defaultMessage: "Model updated",
    id: "whBaV3U/o8",
    description: "AI engine and job model selection · saved",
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
  ownEngineLimits: {
    defaultMessage:
      "{engine} bills your account directly. It doesn’t use guidelines, custom instructions, glossary terms or screenshots.",
    id: "JYS/ZwfCEr",
    description:
      "Shown beside the model picker when a machine translation engine on the workspace's own API key is chosen: who charges for it and what it ignores. {engine} is DeepL or Google Translate",
  },
  deeplKeyHelp: {
    defaultMessage:
      "Use the key of a DeepL API plan, Free or Pro. A DeepL Translator subscription has no API key.",
    id: "d+iKv6f98m",
    description:
      "Under the field for a DeepL API key. DeepL API Free, DeepL API Pro and DeepL Translator are products of DeepL",
  },
  googleTranslateKeyHelp: {
    defaultMessage:
      "Use a Google Cloud API key from a project where the Cloud Translation API is enabled.",
    id: "tun5FveRHi",
    description:
      "Under the field for a Google Translate API key. Cloud Translation API is the name of a Google Cloud service",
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
    defaultMessage: "Couldn't estimate the cost.",
    id: "PNp4O4h8cN",
    description:
      "Shown when working out the price of a Lara translation failed, before a Retry button",
  },
  costAbout: {
    defaultMessage: "about {cost}",
    id: "+yLa3PZ/kw",
    description:
      "Estimated price of a Lara translation, after the number of jobs and strings: 3 jobs · 90 strings · about $1.20",
  },
  costUnder: {
    defaultMessage: "under {cost}",
    id: "ivOvok+JHP",
    description:
      "Estimated price of a very small Lara translation, after the number of jobs and strings: 1 job · 3 strings · under $0.01",
  },
  costUnavailable: {
    defaultMessage: "cost isn’t known yet",
    id: "bObs4xpbQM",
    description:
      "After the number of jobs and strings when no price of the Lara translation is known. It opens the number of words",
  },
  costNothing: {
    defaultMessage: "no cost",
    id: "ljaaleqXdL",
    description:
      "After the number of jobs and strings when Lara has nothing to translate in the chosen languages",
  },
  costRetry: {
    defaultMessage: "Estimate the cost again",
    id: "kQe6rNhGQd",
    description:
      "Button after the number of jobs and strings when working out the price of a Lara translation failed",
  },
});
