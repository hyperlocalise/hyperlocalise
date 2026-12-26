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
  models: {
    defaultMessage: "Models",
    id: "EyzLBTR29C",
    description: "Property of a job whose languages use different AI models: the list of them",
  },
  connection: {
    defaultMessage: "Connection",
    id: "vuseDcIbZV",
    description: "AI engine and job model selection · connection",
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
  modelsByLanguage: {
    defaultMessage: "Models by language",
    id: "L/fFWar45J",
    description:
      "Above the languages of a new job that have a model of their own, each with the name of its AI model or translation engine",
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
});
