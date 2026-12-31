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

export const newEvalDialogMessages = defineMessages({
  title: {
    defaultMessage: "New eval",
    id: "8AZm9mfnfP",
    description: "Title of the dialog that starts an eval",
  },
  description: {
    defaultMessage:
      "Both versions translate the same approved strings, and an AI judge chooses the better translation of each.",
    id: "VXFsmLAW7r",
    description: "What an eval does, at the top of the dialog that starts one",
  },
  start: {
    defaultMessage: "Start eval",
    id: "JDNYRbAvla",
    description: "Button that starts an eval",
  },
  startFailed: {
    defaultMessage: "Couldn't start the eval",
    id: "d21pV1kCz6",
    description: "Shown when an eval didn't start. The reason follows",
  },
  strings: {
    defaultMessage: "Strings",
    id: "9sJqR+tHDH",
    description: "Section of the New eval dialog: which strings both versions translate",
  },
  project: {
    defaultMessage: "Project",
    id: "JIZxs6VQlK",
    description: "Field: the project the strings come from",
  },
  chooseProject: {
    defaultMessage: "Choose a project",
    id: "G3ZipyCtAH",
    description: "Placeholder of the project field",
  },
  searchProjects: {
    defaultMessage: "Search projects…",
    id: "FdrHfEoW7i",
    description: "Placeholder of the search in the list of projects",
  },
  projectsFailed: {
    defaultMessage: "Couldn't load the projects",
    id: "wxG3zH6V5Q",
    description: "Shown in the list of projects when they didn't load",
  },
  projectRequired: {
    defaultMessage: "Choose a project",
    id: "Hg1x8MnpGZ",
    description: "Error when an eval has no project",
  },
  sample: {
    defaultMessage: "Test set",
    id: "XGix38sX+V",
    description: "Field: a saved set of approved strings, or a new one",
  },
  newSample: {
    defaultMessage: "New sample",
    id: "XPUuNLuotg",
    description: "Option that picks approved strings again instead of using a saved test set",
  },
  sampleHelp: {
    defaultMessage: "Use the same test set again to compare its evals with each other.",
    id: "OIZe6+LlrF",
    description: "Help text of the test set field",
  },
  languages: {
    defaultMessage: "Languages",
    id: "6yzGMv8i4c",
    description: "Field: the languages to translate into",
  },
  languagesHelp: {
    defaultMessage: "Each language gets a result of its own",
    id: "IDHn4gcJmn",
    description: "Under the field with the languages of a new eval",
  },
  languageCount: {
    defaultMessage: "{count, plural, one {# language} other {# languages}}",
    id: "Jt0paAEQFk",
    description: "Value of the field when several languages are chosen",
  },
  chooseLanguage: {
    defaultMessage: "Choose a language",
    id: "ENiJVloGk9",
    description: "Placeholder of the language field, and its error",
  },
  searchLanguages: {
    defaultMessage: "Search languages…",
    id: "/RQA17RIKn",
    description: "Placeholder of the search in the list of languages",
  },
  size: {
    defaultMessage: "Up to",
    id: "4Tp1eh+jhi",
    description: "Field: how many strings to pick at most",
  },
  sizeOption: {
    defaultMessage: "{count, plural, one {# string} other {# strings}}",
    id: "3euknUDjA9",
    description: "Option: how many strings to pick at most",
  },
  sizeHelp: {
    defaultMessage: "Chosen from the translations your team has approved.",
    id: "RNmcWyIMSl",
    description: "Help text of the field with the number of strings",
  },
  testSetOption: {
    defaultMessage: "{name} ({count, plural, one {# string} other {# strings}})",
    id: "mG10gA+Xik",
    description: "Option: a saved test set with its number of strings",
  },
  testSetName: {
    defaultMessage: "{project}, {language}, {date}",
    id: "XptiE/KXB/",
    description: "Name given to a new test set, such as Website, German, Dec 25, 2026",
  },
  compare: {
    defaultMessage: "Compare",
    id: "NwngUMMxoj",
    description: "Field: whether an eval compares models or prompts",
  },
  models: {
    defaultMessage: "Models",
    id: "ivrv/Wxwes",
    description: "Option, and section title: an eval that compares two AI models",
  },
  prompts: {
    defaultMessage: "Prompts",
    id: "H/L8PNi555",
    description: "Option: an eval that compares two prompts",
  },
  modelsHelp: {
    defaultMessage: "Two models get the same prompt.",
    id: "5zmiC0OcFj",
    description: "Help text when an eval compares models",
  },
  enginesHelp: {
    defaultMessage: "Translation engines get the text alone, without a prompt.",
    id: "4KT8EMV8W0",
    description:
      "Help text when an eval compares models and at least one is a translation engine, such as DeepL",
  },
  promptsHelp: {
    defaultMessage: "One model gets two prompts.",
    id: "a3GMQsNZ9x",
    description: "Help text when an eval compares prompts",
  },
  currentModel: {
    defaultMessage: "Current",
    id: "xtCQm9yRwC",
    description: "Field: the AI model that is compared against",
  },
  newModel: {
    defaultMessage: "New",
    id: "EW7IzjpCnn",
    description: "Field: the AI model that people want to try",
  },
  sharedModel: {
    defaultMessage: "Same for both",
    id: "XFWRpISs9L",
    description: "Section with the AI model that both prompts run on",
  },
  sharedPrompt: {
    defaultMessage: "Same for both",
    id: "t1zpU0Lxc5",
    description: "Section with the prompt that both AI models get",
  },
  promptOf: {
    defaultMessage: "Prompt of {model}",
    id: "q7URgEAtTH",
    description:
      "Section with the prompt of the only AI model in an eval, because the other version is a translation engine without a prompt. model is a name, such as GPT-6 Luna",
  },
  currentPrompt: {
    defaultMessage: "Current prompt",
    id: "wEmF5uR/wu",
    description: "Section: the prompt that is compared against",
  },
  newPrompt: {
    defaultMessage: "New prompt",
    id: "bQd8Eb5gGB",
    description: "Section: the prompt that people want to try",
  },
  earlierPrompt: {
    defaultMessage: "From an earlier eval",
    id: "WNQZ1xP9oZ",
    description: "Below the name of an earlier version in the list of prompts",
  },
  sameModel: {
    defaultMessage: "Choose two different models.",
    id: "svKucQN71H",
    description: "Error when an eval would compare a model with itself",
  },
  samePrompt: {
    defaultMessage: "Both prompts are the same. Change the instructions or examples of one.",
    id: "eMZgwzPDH2",
    description: "Error when an eval would compare a prompt with itself",
  },
  nameSecond: {
    defaultMessage: "{name}, new",
    id: "JIZex4Afl8",
    description:
      "Name of the new version when it would have the same name as the current one: GPT-6 Luna, with instructions, new",
  },
  model: {
    defaultMessage: "Model",
    id: "CPu0ZYJdcC",
    description: "Field: the AI model of a version",
  },
  examples: {
    defaultMessage: "Examples",
    id: "Ng8O7OaUzM",
    description: "Field: how many approved translations go along with each string",
  },
  examplesOption: {
    defaultMessage: "{count, plural, =0 {None} one {# per string} other {# per string}}",
    id: "4tE+6Hbf5G",
    description: "Option: how many approved translations go along with each string",
  },
  examplesHelp: {
    defaultMessage: "The most similar approved translations, sent along with each string.",
    id: "w/8ETyBY7U",
    description: "Help text of the examples field",
  },
  instructions: {
    defaultMessage: "Instructions",
    id: "T/XIjqoEwm",
    description: "Field: what a version is told in addition to its prompt",
  },
  instructionsPlaceholder: {
    defaultMessage: "Such as “Address the reader informally”",
    id: "qahNL7GYVI",
    description: "Placeholder of the instructions field, with an example",
  },
  prompt: {
    defaultMessage: "Prompt",
    id: "b5Y1a0ajw4",
    description: "Field: the prompt of a version",
  },
  standardPrompt: {
    defaultMessage: "Same as in file translation",
    id: "RdXMw6Y/Xf",
    description: "Option: the version uses the prompt that translates files",
  },
  name: { defaultMessage: "Name", id: "Zzd//EPMTI", description: "Field: the name of a version" },
  nameTooLong: {
    defaultMessage: "Use at most {max, plural, one {# character} other {# characters}}",
    id: "dsJ8rbeahA",
    description: "Error for a name or instructions that are too long",
  },
  nameExamples: {
    defaultMessage: "{count, plural, one {# example} other {# examples}}",
    id: "yLxzCLSz93",
    description: "Part of the name of a version, after its model: GPT-6 Luna, 3 examples",
  },
  nameInstructions: {
    defaultMessage: "with instructions",
    id: "d4B565KhRW",
    description: "Part of the name of a version, after its model: GPT-6 Luna, with instructions",
  },
  calls: {
    defaultMessage: "{count, plural, one {About # AI call} other {About # AI calls}}",
    id: "DOtvBsRBFa",
    description: "How many requests to AI models an eval makes, before it starts",
  },
});
